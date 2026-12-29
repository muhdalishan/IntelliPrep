"""The admin panel: only admins get in, and the credits they set are what the AI limit uses."""

import asyncio

import psycopg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.streaks import local_today
from app.core.usage import DatabaseUsageStore, get_usage_store
from app.db.session import get_sessionmaker
from app.main import app


@pytest.fixture
def factory(pg_uri):
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    return async_sessionmaker(engine, expire_on_commit=False)


@pytest.fixture
def store(factory):
    return DatabaseUsageStore(factory)


@pytest.fixture
def client(factory, store):
    app.dependency_overrides[get_sessionmaker] = lambda: factory
    app.dependency_overrides[get_usage_store] = lambda: store
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def account(db, make_token):
    def make(name):
        uid = db.new_user(name)
        email = db.conn.execute("select email from profiles where id = %s", (uid,)).fetchone()[
            "email"
        ]
        return str(uid), {"Authorization": f"Bearer {make_token(sub=str(uid), email=email)}"}, email

    return make


@pytest.fixture
def owner(account, monkeypatch):
    uid, headers, email = account("Owner")
    monkeypatch.setattr(get_settings(), "admin_emails", f" {email.upper()} , other@x.pk")
    return uid, headers


def test_students_are_kept_out(client, account, owner) -> None:
    uid, headers, _ = account("Bob")
    assert client.get("/api/admin/access", headers=headers).json() == {"admin": False}
    paths = client.get("/openapi.json").json()["paths"]
    tried = 0
    for path, methods in paths.items():
        if not path.startswith("/api/admin/") or path == "/api/admin/access":
            continue
        for method in methods:
            body = {"admin": True, "credits": 5, "daily_credits": 5}
            sent = {} if method == "get" else {"json": body}
            url = path.replace("{user_id}", uid)
            assert client.request(method, url, headers=headers, **sent).status_code == 403, path
            assert client.request(method, url, **sent).status_code == 401, path
            tried += 1
    assert tried == 8


def test_students_cannot_touch_the_tables(db) -> None:
    uid = db.new_user("Bob")
    for statement in (
        "insert into app_admins (user_id) values (auth.uid())",
        "insert into ai_credits (user_id, bonus_tokens) values (auth.uid(), 999)",
        "update ai_settings set daily_tokens = 999999999",
        "select * from ai_credits",
        "select * from admin_log",
    ):
        with pytest.raises(psycopg.errors.InsufficientPrivilege), db.as_user(uid) as conn:
            conn.execute(statement)


def test_daily_amount_bonus_and_pause_reach_the_ai_limit(client, account, owner, store) -> None:
    _, admin = owner
    uid, headers, email = account("Alice")
    url = f"/api/admin/students/{uid}"

    assert client.patch(url, json={"daily_credits": 2}, headers=admin).json()["custom_daily"]
    bonus = client.post(f"{url}/bonus", json={"credits": 3}, headers=admin).json()
    assert (bonus["daily_credits"], bonus["bonus_credits"]) == (2, 3)

    # 1,500 fits in the day; the next 1,500 goes 1,000 over, which the bonus pays for.
    asyncio.run(store.add(uid, local_today(None), 1500, 1))
    assert asyncio.run(store.plan(uid)).bonus == 3000
    asyncio.run(store.add(uid, local_today(None), 1500, 1))
    assert asyncio.run(store.plan(uid)).bonus == 2000
    left = client.get("/api/auth/ai-allowance", headers=headers).json()
    assert (left["used"], left["budget"], left["bonus"]) == (3000, 2000, 2000)
    assert left["left"] == pytest.approx(0.5)

    # Out of both: refused.
    asyncio.run(store.add(uid, local_today(None), 5000, 1))
    ask = {"json": {"text": "TCP uses a three-way handshake."}, "headers": headers}
    assert client.post("/api/summary/generate", **ask).status_code == 429

    client.patch(url, json={"paused": True}, headers=admin)
    refused = client.post("/api/summary/generate", **ask)
    assert refused.status_code == 403 and "paused" in refused.json()["detail"]

    found = client.get(f"/api/admin/students?search={email}", headers=admin).json()
    assert found["total"] == 1 and found["students"][0]["used_today"] == 8
    detail = client.get(url, headers=admin).json()
    assert [entry["action"] for entry in detail["log"]] == ["paused", "bonus", "daily"]
    assert len(detail["days"]) == 14 and detail["days"][-1]["credits"] == 8
    restored = client.patch(url, json={"use_default": True, "paused": False}, headers=admin).json()
    assert not restored["custom_daily"] and not restored["paused"]


def test_default_amount_applies_to_everyone_without_their_own(client, account, owner, store, db):
    _, admin = owner
    uid, _, _ = account("Carol")
    try:
        client.put("/api/admin/settings", json={"daily_credits": 77}, headers=admin)
        assert asyncio.run(store.plan(uid)).daily == 77_000
        overview = client.get("/api/admin/overview", headers=admin).json()
        assert overview["default_daily_credits"] == 77 and len(overview["days"]) == 14
        assert client.get("/api/admin/log", headers=admin).json()[0]["action"] == "default"
    finally:
        db.conn.execute("update ai_settings set daily_tokens = null")


def test_admins_can_be_added_and_removed_but_not_the_owner(client, account, owner) -> None:
    owner_id, admin = owner
    uid, headers, _ = account("Dina")
    role = f"/api/admin/students/{uid}/role"
    assert client.put(role, json={"admin": True}, headers=admin).json()["admin"]
    assert client.get("/api/admin/overview", headers=headers).status_code == 200
    assert client.put(role, json={"admin": False}, headers=headers).status_code == 409
    remove_owner = client.put(
        f"/api/admin/students/{owner_id}/role", json={"admin": False}, headers=headers
    )
    assert remove_owner.status_code == 409
    listed = client.get("/api/admin/students?show=admins", headers=admin).json()["students"]
    assert {owner_id, uid} <= {student["id"] for student in listed}
    client.put(role, json={"admin": False}, headers=admin)
    assert client.get("/api/admin/overview", headers=headers).status_code == 403


def test_search_treats_wildcards_as_text_and_rejects_bad_amounts(client, account, owner) -> None:
    _, admin = owner
    uid, _, _ = account("Eve")
    assert client.get("/api/admin/students?search=%25", headers=admin).json()["total"] == 0
    for show in ("paused", "custom"):
        assert client.get(f"/api/admin/students?show={show}", headers=admin).status_code == 200
    bonus = f"/api/admin/students/{uid}/bonus"
    assert client.post(bonus, json={"credits": 0}, headers=admin).status_code == 422
    assert client.post(bonus, json={"credits": -5}, headers=admin).json()["bonus_credits"] == 0
    missing = "/api/admin/students/00000000-0000-0000-0000-00000000dead"
    assert client.get(missing, headers=admin).status_code == 404
