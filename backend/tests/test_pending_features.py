"""OCR of scanned pages, file storage, SMS, WhatsApp and push delivery, and the weekly email."""

import asyncio
import json
from datetime import UTC, datetime
from io import BytesIO

import httpx
import pytest
from PIL import Image, ImageDraw

from app.core import files, llm, ocr
from app.core.config import get_settings
from app.core.pdf import extract_pdf
from app.modules.notifications import channels, weekly
from app.modules.notifications.channels import deliver


def scanned_pdf(pages: int = 2) -> bytes:
    """A PDF whose pages are only pictures, like a scanner makes: no text layer at all."""
    images = []
    for number in range(pages):
        image = Image.new("RGB", (900, 1200), "white")
        ImageDraw.Draw(image).text(
            (80, 80), f"Page {number + 1}: Dijkstra's algorithm", fill="black"
        )
        images.append(image)
    out = BytesIO()
    images[0].save(out, format="PDF", save_all=True, append_images=images[1:])
    return out.getvalue()


@pytest.fixture
def settings(monkeypatch):
    s = get_settings()

    def set_(**values):
        for key, value in values.items():
            monkeypatch.setattr(s, key, value)

    return set_


# OCR -------------------------------------------------------------------------------


def test_scanned_pages_have_no_text_but_have_images() -> None:
    pdf = scanned_pdf()
    assert extract_pdf(pdf).empty_pages == [1, 2]
    images = ocr.page_images(pdf, [1, 2])
    assert set(images) == {1, 2}
    assert all(data.startswith(b"\xff\xd8") for data in images.values())  # sent as JPEG
    assert ocr.has_scans(pdf, [1, 2])


def test_scanned_pages_are_transcribed(monkeypatch) -> None:
    seen: list[str] = []

    async def fake_text(instructions, input, max_output_tokens=4000):
        seen.append(input[0]["content"][1]["image_url"][:23])
        return "Dijkstra's algorithm\nfinds shortest paths." if len(seen) == 1 else ocr.BLANK

    monkeypatch.setattr(llm, "generate_text", fake_text)
    texts = asyncio.run(ocr.read_scanned_pages(scanned_pdf(), [1, 2]))
    assert seen == ["data:image/jpeg;base64,"] * 2
    assert texts == {1: "Dijkstra's algorithm\nfinds shortest paths."}  # a blank page stays empty


def test_ocr_reads_at_most_the_page_limit(monkeypatch, settings) -> None:
    settings(ocr_max_pages=1)
    calls = 0

    async def fake_text(instructions, input, max_output_tokens=4000):
        nonlocal calls
        calls += 1
        return "text"

    monkeypatch.setattr(llm, "generate_text", fake_text)
    assert asyncio.run(ocr.read_scanned_pages(scanned_pdf(3), [1, 2, 3])) == {1: "text"}
    assert calls == 1


def test_ocr_reports_when_no_scan_could_be_read(monkeypatch) -> None:
    async def down(instructions, input, max_output_tokens=4000):
        raise llm.AIUnavailable("The AI is busy right now. Try again in a minute.")

    monkeypatch.setattr(llm, "generate_text", down)
    with pytest.raises(llm.AIUnavailable, match="busy"):
        asyncio.run(ocr.read_scanned_pages(scanned_pdf(), [1, 2]))


# File storage ------------------------------------------------------------------------


def test_files_stay_in_the_database_without_a_service_key(settings) -> None:
    settings(supabase_service_role_key="")
    assert asyncio.run(files.stash("documents/a.pdf", b"%PDF-", "application/pdf")) == (
        b"%PDF-",
        None,
    )
    assert asyncio.run(files.load(memoryview(b"abc"), None)) == b"abc"


def test_files_go_to_storage_with_a_service_key(monkeypatch, settings) -> None:
    settings(supabase_url="https://p.supabase.co", supabase_service_role_key="service-key")
    stored: dict[str, bytes] = {}

    async def put(path, data, content_type):
        stored[path] = data

    async def get(path):
        return stored[path]

    monkeypatch.setattr(files, "put_object", put)
    monkeypatch.setattr(files, "get_object", get)
    data, path = asyncio.run(files.stash("groups/g/1/notes.pdf", b"%PDF-1", "application/pdf"))
    assert (data, path) == (None, "groups/g/1/notes.pdf")
    assert asyncio.run(files.load(None, path)) == b"%PDF-1"


def test_storage_creates_its_bucket_on_first_upload(monkeypatch, settings) -> None:
    settings(supabase_url="https://p.supabase.co", supabase_service_role_key="service-key")
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(f"{request.method} {request.url.path}")
        assert request.headers["Authorization"] == "Bearer service-key"
        if request.url.path == "/storage/v1/bucket":
            return httpx.Response(200, json={"name": "intelliprep-files"})
        if len(calls) == 1:
            return httpx.Response(404, json={"error": "Bucket not found"})
        return httpx.Response(200, json={"Key": "ok"})

    transport = httpx.MockTransport(handler)
    real_client = httpx.AsyncClient
    monkeypatch.setattr(files.httpx, "AsyncClient", lambda **kw: real_client(transport=transport))
    asyncio.run(files.put_object("documents/u/s/d/a.pdf", b"%PDF-", "application/pdf"))
    assert calls == [
        "POST /storage/v1/object/intelliprep-files/documents/u/s/d/a.pdf",
        "POST /storage/v1/bucket",
        "POST /storage/v1/object/intelliprep-files/documents/u/s/d/a.pdf",
    ]


# SMS, WhatsApp and push ------------------------------------------------------------------


def reminder(channel: str, **extra) -> dict:
    return {
        "id": "r1",
        "channel": channel,
        "message": "Revise heaps",
        "subject_name": "DSA",
        **extra,
    }


@pytest.fixture
def twilio(monkeypatch, settings):
    settings(
        twilio_account_sid="AC1",
        twilio_auth_token="token",  # noqa: S106
        twilio_sms_from="+15550001111",
        twilio_whatsapp_from="whatsapp:+14155238886",
    )
    sent: list[tuple[str, str, str]] = []

    async def post(to, sender, text):
        sent.append((to, sender, text))
        return httpx.Response(201, json={"sid": "SM1"})

    monkeypatch.setattr(channels, "post_twilio", post)
    return sent


def test_sms_and_whatsapp_go_to_the_students_phone(twilio) -> None:
    assert {"sms", "whatsapp"} <= set(channels.available_channels())
    assert asyncio.run(deliver(reminder("sms", phone="+923001234567"))).ok
    assert asyncio.run(deliver(reminder("whatsapp", phone="+923001234567"))).ok
    assert twilio == [
        ("+923001234567", "+15550001111", "IntelliPrep reminder: DSA: Revise heaps"),
        (
            "whatsapp:+923001234567",
            "whatsapp:+14155238886",
            "IntelliPrep reminder: DSA: Revise heaps",
        ),
    ]


def test_sms_needs_a_phone_number(twilio) -> None:
    result = asyncio.run(deliver(reminder("sms", phone=None)))
    assert not result.ok and not result.retry
    assert "phone number" in result.error
    assert twilio == []


def test_channels_are_only_offered_when_configured(settings) -> None:
    settings(twilio_account_sid="", twilio_auth_token="", vapid_public_key="", vapid_private_key="")
    offered = channels.available_channels()
    assert "sms" not in offered and "whatsapp" not in offered and "push" not in offered


@pytest.fixture
def vapid(settings):
    settings(vapid_public_key="pub", vapid_private_key="priv", vapid_subject="mailto:a@b.c")


def test_push_reaches_every_browser_and_drops_withdrawn_ones(vapid) -> None:
    pushed: list[tuple[str, dict]] = []

    async def push(subscription, payload):
        pushed.append((subscription["endpoint"], json.loads(payload)))
        return 410 if subscription["endpoint"].endswith("old") else 201

    subscriptions = [
        {"endpoint": "https://push.example/new", "p256dh": "k", "auth": "a"},
        {"endpoint": "https://push.example/old", "p256dh": "k", "auth": "a"},
    ]
    result = asyncio.run(deliver(reminder("push", push_subscriptions=subscriptions), push=push))
    assert result.ok
    assert result.expired_endpoints == ["https://push.example/old"]
    assert pushed[0][1]["body"] == "DSA: Revise heaps"


def test_push_with_no_browsers_says_how_to_fix_it(vapid) -> None:
    result = asyncio.run(deliver(reminder("push", push_subscriptions=[])))
    assert not result.ok and "Settings" in result.error


def test_push_service_outage_is_retried(vapid) -> None:
    async def down(subscription, payload):
        return 503

    subscriptions = [{"endpoint": "https://push.example/x", "p256dh": "k", "auth": "a"}]
    result = asyncio.run(deliver(reminder("push", push_subscriptions=subscriptions), push=down))
    assert not result.ok and result.retry


# Weekly email ----------------------------------------------------------------------------


def test_weekly_email_is_due_on_sunday_evening_local_time() -> None:
    sunday_7pm_karachi = datetime(2026, 11, 22, 14, 0, tzinfo=UTC)
    saturday = datetime(2026, 11, 21, 14, 0, tzinfo=UTC)
    sunday_noon_karachi = datetime(2026, 11, 22, 7, 0, tzinfo=UTC)
    assert weekly.is_due(sunday_7pm_karachi, "Asia/Karachi")
    assert not weekly.is_due(saturday, "Asia/Karachi")
    assert not weekly.is_due(sunday_noon_karachi, "Asia/Karachi")


def test_weekly_summary_reads_like_a_note() -> None:
    text = weekly.summary(
        "Ayesha Khan", {"cards": 42, "quizzes": 3, "quiz_average": 78, "uploads": 0, "upcoming": 2}
    )
    assert text.startswith("Hi Ayesha,")
    assert "- 42 flashcards reviewed" in text
    assert "- 3 quizzes taken, averaging 78%" in text
    assert "uploaded" not in text
    assert "2 reminders" in text
    quiet = weekly.summary(
        "", {"cards": 0, "quizzes": 0, "quiz_average": None, "uploads": 0, "upcoming": 0}
    )
    assert "No study logged this week" in quiet


def test_supabase_admin_headers_for_both_kinds_of_key(monkeypatch) -> None:
    from app.core.config import get_settings
    from app.core.files import supabase_admin_headers

    settings = get_settings()
    monkeypatch.setattr(settings, "supabase_service_role_key", "eyJhbGciOiJIUzI1NiJ9.legacy")
    legacy = supabase_admin_headers()
    assert legacy["apikey"] == legacy["Authorization"].removeprefix("Bearer ")
    # New secret keys aren't JWTs: Supabase wants them only in `apikey`.
    monkeypatch.setattr(settings, "supabase_service_role_key", "sb_secret_abc123")
    assert supabase_admin_headers() == {"apikey": "sb_secret_abc123"}
