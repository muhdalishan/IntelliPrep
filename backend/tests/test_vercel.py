"""What changes when the API runs on Vercel: held replies, stored uploads and scheduled jobs."""

import asyncio
import io

import httpx
import pytest
from fastapi import BackgroundTasks, FastAPI, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient

from app.core import background, files
from app.core.config import Settings
from app.core.security import CurrentUser
from app.main import app, create_app
from app.modules.cron import router as cron
from app.modules.uploads import router as uploads


def run_app(path: str, hold_seconds: float = 5) -> list[str]:
    """Calls a small app through the middleware; returns what happened, in order."""
    log: list[str] = []
    inner = FastAPI()

    @inner.middleware("http")
    async def passthrough(request, call_next):
        return await call_next(request)

    async def work(name: str) -> None:
        await asyncio.sleep(0.1)
        log.append(name)

    @inner.get("/json")
    async def reply(tasks: BackgroundTasks) -> dict:
        tasks.add_task(work, "task")
        background.spawn(work("spawned"))
        return {"ok": True}

    @inner.get("/stream")
    async def stream(tasks: BackgroundTasks):
        async def lines():
            yield "a\n"
            await asyncio.sleep(0.02)
            yield "b\n"

        return StreamingResponse(lines())

    async def send(message) -> None:
        if message["type"] == "http.response.start":
            log.append("start")
            return
        if text := message.get("body", b"").decode().strip():
            log.append(text)
        if not message.get("more_body"):
            log.append("end")

    async def receive():
        await asyncio.sleep(10)

    scope = {
        "type": "http",
        "method": "GET",
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "headers": [],
        "http_version": "1.1",
        "scheme": "http",
        "server": ("t", 80),
        "client": ("c", 1),
        "root_path": "",
    }
    asyncio.run(background.FinishBeforeReply(inner, hold_seconds)(scope, receive, send))
    return log


def test_a_reply_waits_for_its_background_work() -> None:
    log = run_app("/json")
    assert sorted(log[:2]) == ["spawned", "task"]
    assert log[2:] == ["start", '{"ok":true}', "end"]


def test_a_stream_still_arrives_in_pieces() -> None:
    assert run_app("/stream") == ["start", "a", "b", "end"]


def test_a_reply_goes_out_when_work_takes_too_long() -> None:
    log = run_app("/json", hold_seconds=0.05)
    assert log.index("start") < log.index("task")
    assert "end" in log and "spawned" in log


@pytest.fixture
def on_vercel(monkeypatch):
    settings = Settings(
        _env_file=None,
        vercel=True,
        cron_secret="s3cret",  # noqa: S106
        supabase_url="https://p.supabase.co",
        supabase_service_role_key="key",
    )
    for module in (files, uploads, cron):
        monkeypatch.setattr(module, "get_settings", lambda: settings)
    return settings


def test_middleware_is_installed_only_on_vercel(monkeypatch) -> None:
    def installed(vercel: bool) -> bool:
        settings = Settings(_env_file=None, environment="local", vercel=vercel)
        monkeypatch.setattr("app.main.get_settings", lambda: settings)
        return any(m.cls is background.FinishBeforeReply for m in create_app().user_middleware)

    assert installed(True) and not installed(False)


def test_jobs_need_the_secret(on_vercel, monkeypatch) -> None:
    async def done(_factory):
        return {"sent": 1}

    monkeypatch.setattr(cron, "get_sessionmaker", lambda: None)
    monkeypatch.setattr(cron.scheduler, "dispatch_due", done)
    monkeypatch.setattr(cron.maintenance, "run_once", done)
    client = TestClient(app)
    for path in ("/api/cron/reminders", "/api/cron/maintenance"):
        assert client.post(path).status_code == 401
        assert client.post(path, headers={"Authorization": "Bearer no"}).status_code == 401
        good = client.post(path, headers={"Authorization": "Bearer s3cret"})
        assert good.json() == {"sent": 1}
    on_vercel.cron_secret = ""
    assert client.post(path, headers={"Authorization": "Bearer "}).status_code == 401


def user(name: str) -> CurrentUser:
    return CurrentUser(id=name, email=None, claims={})


def test_large_upload_round_trip_stays_with_its_owner(on_vercel, monkeypatch) -> None:
    stored: dict[str, bytes] = {}

    def storage(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if "/object/upload/sign/" in path and request.method == "POST":
            relative = path.removeprefix("/storage/v1")
            return httpx.Response(200, json={"url": f"{relative}?token=t"})
        if request.method == "GET":
            key = path.split("/object/intelliprep-files/")[1]
            if key not in stored:
                return httpx.Response(404, json={"error": "not_found"})
            return httpx.Response(200, content=stored[key])
        if request.method == "DELETE":
            stored.clear()
            return httpx.Response(200, json=[])
        raise AssertionError(f"Unexpected call: {request.method} {path}")

    transport = httpx.MockTransport(storage)
    real_client = httpx.AsyncClient
    monkeypatch.setattr(files.httpx, "AsyncClient", lambda **kw: real_client(transport=transport))

    async def scenario() -> None:
        target = await uploads.start_upload(uploads.UploadIn(size=100), user("alice"))
        prefix = "https://p.supabase.co/storage/v1/object/upload/sign/intelliprep-files/"
        assert target.url.startswith(prefix + "uploads/alice/")
        assert target.url.endswith("?token=t")
        key = target.url.removeprefix(prefix).split("?")[0]

        async def read(who: str, limit: int) -> bytes:
            stand_in = io.BytesIO(target.reference.encode())
            return await uploads.read_upload(
                UploadFile(stand_in, filename="a.pdf"), user(who), limit
            )

        stored[key] = b"x" * 100
        with pytest.raises(files.StorageError):
            await read("bob", 1000)
        assert await read("alice", 1000) == b"x" * 100
        assert stored == {}
        stored[key] = b"x" * 100
        assert len(await read("alice", 50)) == 51  # enough for the caller to refuse it

        plain = UploadFile(io.BytesIO(b"%PDF-1"), filename="b.pdf")
        assert await uploads.read_upload(plain, user("alice"), 1000) == b"%PDF-1"
        with pytest.raises(HTTPException):
            await uploads.start_upload(uploads.UploadIn(size=26 * 1024 * 1024), user("alice"))

    asyncio.run(scenario())


def test_other_servers_take_files_directly(on_vercel) -> None:
    on_vercel.vercel = False
    target = asyncio.run(uploads.start_upload(uploads.UploadIn(size=100), user("alice")))
    assert target.url is None and target.reference is None


def test_vercel_needs_storage() -> None:
    settings = Settings(_env_file=None, environment="production", vercel=True)
    assert "SUPABASE_SERVICE_ROLE_KEY" in settings.missing_for_deploy()
