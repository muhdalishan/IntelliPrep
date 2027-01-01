"""The admin panel: only admins get in, and the amounts they set are what the AI limit uses."""

import asyncio
import json
from datetime import timedelta
from typing import Annotated

import httpx
import psycopg
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user
from app.core.streaks import local_today
from app.core.usage import DatabaseUsageStore, get_usage_store
from app.db.session import get_sessionmaker, get_user_db, user_session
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
    async def as_student(user: Annotated[CurrentUser, Depends(get_current_user)]):
        async with user_session(factory, user) as session:
            yield session

    app.dependency_overrides[get_user_db] = as_student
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
    monkeypatch.setattr(get_settings(), "supabase_service_role_key", "")  # never the real one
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
            body = {"admin": True, "usd": 5, "daily_usd": 5}
            sent = {} if method == "get" else {"json": body}
            url = path.replace("{user_id}", uid)
            assert client.request(method, url, headers=headers, **sent).status_code == 403, path
            assert client.request(method, url, **sent).status_code == 401, path
            tried += 1
    assert tried == 10


def test_students_cannot_touch_the_tables(db) -> None:
    uid = db.new_user("Bob")
    for statement in (
        "insert into app_admins (user_id) values (auth.uid())",
        "insert into ai_credits (user_id, bonus_micros) values (auth.uid(), 999)",
        "update ai_settings set daily_micros = 999999999",
        "select * from ai_credits",
        "select * from admin_log",
    ):
        with pytest.raises(psycopg.errors.InsufficientPrivilege), db.as_user(uid) as conn:
            conn.execute(statement)


def test_daily_amount_bonus_and_pause_reach_the_ai_limit(client, account, owner, store) -> None:
    _, admin = owner
    uid, headers, email = account("Alice")
    url = f"/api/admin/students/{uid}"

    assert client.patch(url, json={"daily_usd": 0.2}, headers=admin).json()["custom_daily"]
    bonus = client.post(f"{url}/bonus", json={"usd": 0.3}, headers=admin).json()
    assert (bonus["daily_usd"], bonus["bonus_usd"]) == (0.2, 0.3)

    def spend(cents: int, feature="chat", model="gpt-5.4-mini", **more) -> None:
        charge = store.charge(
            uid, local_today(None), feature, model, 1000, cents * 10_000, 1, **more
        )
        asyncio.run(charge)

    # 15 cents fit in the day; the next 15 go 10 over, which the bonus pays for.
    spend(15)
    assert asyncio.run(store.plan(uid)).bonus == 300_000
    spend(15)
    assert asyncio.run(store.plan(uid)).bonus == 200_000
    left = client.get("/api/auth/ai-allowance", headers=headers).json()
    assert (left["used_usd"], left["budget_usd"], left["bonus_usd"]) == (0.3, 0.2, 0.2)
    assert left["left"] == pytest.approx(0.5)

    # Out of both: refused.
    spend(50, "live", "gpt-realtime-mini", seconds=75)
    ask = {"json": {"text": "TCP uses a three-way handshake."}, "headers": headers}
    assert client.post("/api/summary/generate", **ask).status_code == 429

    client.patch(url, json={"paused": True}, headers=admin)
    refused = client.post("/api/summary/generate", **ask)
    assert refused.status_code == 403 and "paused" in refused.json()["detail"]

    found = client.get(f"/api/admin/students?search={email}", headers=admin).json()
    assert found["total"] == 1
    student = found["students"][0]
    assert [student[f"used_{span}_usd"] for span in ("today", "week", "month")] == [0.8] * 3
    assert student["live_seconds_month"] == 75 and student["bonus_usd"] == 0
    detail = client.get(url, headers=admin).json()
    assert [entry["action"] for entry in detail["log"]] == ["paused", "bonus", "daily"]
    assert [entry["detail"] for entry in detail["log"]] == [
        {},
        {"usd": 0.3},
        {"before_usd": 0.5, "after_usd": 0.2},
    ]
    assert len(detail["days"]) == 14 and detail["days"][-1]["cost_usd"] == 0.8
    assert detail["features"] == [
        {"feature": "live", "cost_usd": 0.5, "requests": 1, "seconds": 75},
        {"feature": "chat", "cost_usd": 0.3, "requests": 2, "seconds": 0},
    ]
    restored = client.patch(url, json={"use_default": True, "paused": False}, headers=admin).json()
    assert not restored["custom_daily"] and not restored["paused"]


def test_use_is_added_up_by_week_and_month(client, account, owner, store, db) -> None:
    _, admin = owner
    db.conn.execute("delete from ai_usage")
    db.conn.execute("delete from ai_usage_detail")
    today = local_today(None)
    old, _, _ = account("Farah")
    new, _, _ = account("Gul")
    for uid, days_ago, cents in (
        (old, 29, 50),
        (old, 30, 99),
        (new, 0, 10),
        (new, 6, 5),
        (new, 7, 1),
    ):
        day = today - timedelta(days=days_ago)
        asyncio.run(store.charge(uid, day, "chat", "gpt-5.4-mini", 10, cents * 10_000, 1))

    def first(sort: str) -> dict:
        url = f"/api/admin/students?sort={sort}"
        return client.get(url, headers=admin).json()["students"][0]

    assert (first("month")["id"], first("month")["used_month_usd"]) == (old, 0.5)
    top = first("usage")
    assert top["id"] == new
    assert (top["used_today_usd"], top["used_week_usd"], top["used_month_usd"]) == (0.1, 0.15, 0.16)
    overview = client.get("/api/admin/overview", headers=admin).json()
    assert (overview["cost_today_usd"], overview["cost_month_usd"]) == (0.1, 0.66)
    assert overview["requests_today"] == 1 and overview["active_today"] == 1
    assert overview["features"] == [
        {"feature": "chat", "cost_usd": 0.66, "requests": 4, "seconds": 0}
    ]


def test_default_amount_applies_to_everyone_without_their_own(client, account, owner, store, db):
    _, admin = owner
    uid, _, _ = account("Carol")
    try:
        client.put("/api/admin/settings", json={"daily_usd": 0.77}, headers=admin)
        assert asyncio.run(store.plan(uid)).daily == 770_000
        overview = client.get("/api/admin/overview", headers=admin).json()
        assert overview["default_daily_usd"] == 0.77 and len(overview["days"]) == 14
        entry = client.get("/api/admin/log", headers=admin).json()[0]
        assert entry["action"] == "default"
        assert entry["detail"] == {"before_usd": 0.5, "after_usd": 0.77}
    finally:
        db.conn.execute("update ai_settings set daily_micros = 500000")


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
    assert client.post(bonus, json={"usd": 0}, headers=admin).status_code == 422
    assert client.post(bonus, json={"usd": 100.01}, headers=admin).status_code == 422
    for amount in (-0.01, 100.01):
        sent = {"json": {"daily_usd": amount}, "headers": admin}
        assert client.patch(f"/api/admin/students/{uid}", **sent).status_code == 422
        assert client.put("/api/admin/settings", **sent).status_code == 422
    assert client.post(bonus, json={"usd": -5}, headers=admin).json()["bonus_usd"] == 0
    missing = "/api/admin/students/00000000-0000-0000-0000-00000000dead"
    assert client.get(missing, headers=admin).status_code == 404


@pytest.fixture
def supabase(monkeypatch):
    """Stands in for Supabase's admin API; set `status` to make it fail."""
    calls: list[tuple[str, str, dict]] = []
    answer = {"status": 200}

    def handler(request: httpx.Request) -> httpx.Response:
        sent = json.loads(request.content) if request.content else {}
        calls.append((request.method, request.url.path, sent))
        return httpx.Response(answer["status"], json={})

    real = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler))
    )
    monkeypatch.setattr(get_settings(), "supabase_service_role_key", "service-key")
    return calls, answer


def test_a_blocked_student_is_shut_out_until_unblocked(client, account, owner, supabase) -> None:
    calls, answer = supabase
    _, admin = owner
    uid, headers, _ = account("Mallory")
    _, other, _ = account("Nida")
    url = f"/api/admin/students/{uid}"
    assert client.get("/api/auth/me", headers=headers).status_code == 200

    blocked = client.put(
        f"{url}/block", json={"blocked": True, "reason": " Spam in groups "}, headers=admin
    ).json()
    assert blocked["blocked_at"] and blocked["block_reason"] == "Spam in groups"
    user_api = f"/auth/v1/admin/users/{uid}"
    assert calls == [("PUT", user_api, {"ban_duration": "876000h"})]

    tries = [
        client.get("/api/auth/me", headers=headers),
        client.get("/api/workspace/subjects", headers=headers),
        client.get("/api/auth/ai-allowance", headers=headers),
        client.post("/api/summary/generate", json={"text": "TCP uses IP."}, headers=headers),
        client.delete("/api/auth/account", headers=headers),
    ]
    for response in tries:
        assert response.status_code == 403
        assert response.json()["code"] == "account_blocked"
        assert response.json()["reason"] == "Spam in groups"
    assert len(calls) == 1  # the account wasn't deleted
    assert client.get("/api/auth/me", headers=other).status_code == 200

    listed = client.get("/api/admin/students?show=blocked", headers=admin).json()["students"]
    assert uid in {student["id"] for student in listed}
    assert client.get("/api/admin/overview", headers=admin).json()["blocked"] == len(listed)
    role = client.put(f"{url}/role", json={"admin": True}, headers=admin)
    assert role.status_code == 409

    # If Supabase can't let them sign in again, they stay blocked and the admin is told.
    answer["status"] = 500
    assert client.put(f"{url}/block", json={"blocked": False}, headers=admin).status_code == 502
    assert client.get("/api/auth/me", headers=headers).status_code == 403
    answer["status"] = 200
    after = client.put(f"{url}/block", json={"blocked": False}, headers=admin).json()
    assert after["blocked_at"] is None and after["block_reason"] == ""
    assert calls[-1] == ("PUT", user_api, {"ban_duration": "none"})
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    log = client.get(url, headers=admin).json()["log"]
    assert [entry["action"] for entry in log] == ["unblocked", "blocked"]


def test_blocking_holds_even_when_supabase_is_down(client, account, owner, supabase) -> None:
    _, answer = supabase
    answer["status"] = 500
    uid, headers, _ = account("Trent")
    block = f"/api/admin/students/{uid}/block"
    assert client.put(block, json={"blocked": True}, headers=owner[1]).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 403


def test_admins_cannot_be_blocked_or_deleted(client, account, owner) -> None:
    owner_id, admin = owner
    uid, _, email = account("Zara")
    client.put(f"/api/admin/students/{uid}/role", json={"admin": True}, headers=admin)
    for one in (owner_id, uid):
        url = f"/api/admin/students/{one}"
        assert client.put(f"{url}/block", json={"blocked": True}, headers=admin).status_code == 409
        assert client.delete(url, params={"email": email}, headers=admin).status_code == 409


def test_deleting_a_student_needs_their_email(client, account, owner, supabase) -> None:
    calls, _ = supabase
    _, admin = owner
    uid, _, email = account("Omar")
    url = f"/api/admin/students/{uid}"
    assert client.delete(url, headers=admin).status_code == 422
    assert client.delete(url, params={"email": "x@x.pk"}, headers=admin).status_code == 422
    assert calls == []
    assert client.delete(url, params={"email": email.upper()}, headers=admin).status_code == 204
    assert calls == [("DELETE", f"/auth/v1/admin/users/{uid}", {})]
    entry = client.get("/api/admin/log", headers=admin).json()[0]
    assert (entry["action"], entry["detail"]) == ("deleted", {"name": "Omar"})


def test_everything_works_before_the_block_columns_exist(client, account, owner, db) -> None:
    _, admin = owner
    uid, headers, _ = account("Early")
    client.patch(f"/api/admin/students/{uid}", json={"daily_usd": 1}, headers=admin)
    db.conn.execute("alter table ai_credits rename column blocked_at to hidden_at")
    try:
        assert client.get("/api/auth/me", headers=headers).status_code == 200
        assert client.get("/api/auth/ai-allowance", headers=headers).status_code == 200
        assert client.get("/api/admin/overview", headers=admin).json()["blocked"] == 0
        assert client.get("/api/admin/students", headers=admin).status_code == 200
        block = client.put(
            f"/api/admin/students/{uid}/block", json={"blocked": True}, headers=admin
        )
        assert block.status_code == 503
    finally:
        db.conn.execute("alter table ai_credits rename column hidden_at to blocked_at")
