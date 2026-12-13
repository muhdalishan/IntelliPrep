"""Scanned uploads, restart recovery, Storage clean-up, phone and push settings, subject details,
account deletion and the weekly email, against a real database."""

import asyncio
from datetime import UTC, datetime
from typing import Annotated

import httpx
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core import llm
from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user
from app.db.session import get_sessionmaker, get_user_db, user_session
from app.main import app
from app.modules.auth import router as auth_router
from app.modules.documents import ingestion
from app.modules.notifications import weekly
from tests.db.test_rag_api import fake_vector
from tests.test_documents import make_pdf
from tests.test_pending_features import scanned_pdf


@pytest.fixture
def factory(pg_uri):
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    return async_sessionmaker(engine, expire_on_commit=False)


@pytest.fixture
def client(factory):
    async def test_db(user: Annotated[CurrentUser, Depends(get_current_user)]):
        async with user_session(factory, user) as session:
            yield session

    app.dependency_overrides[get_user_db] = test_db
    app.dependency_overrides[get_sessionmaker] = lambda: factory
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def ai(monkeypatch):
    """Fake embeddings, and a vision model that reads every scanned page as the same text."""
    read: list[str] = []

    async def fake_embed(texts):
        return [fake_vector(t) for t in texts]

    async def fake_text(instructions, input, max_output_tokens=4000):
        read.append("page")
        return "Dijkstra's algorithm finds shortest paths with a priority queue."

    monkeypatch.setattr(llm, "embed", fake_embed)
    monkeypatch.setattr(llm, "generate_text", fake_text)
    return read


@pytest.fixture
def student(db, make_token):
    def make(name):
        uid = db.new_user(name)
        return uid, {"Authorization": f"Bearer {make_token(sub=str(uid))}"}

    return make


@pytest.fixture
def settings(monkeypatch):
    s = get_settings()

    def set_(**values):
        for key, value in values.items():
            monkeypatch.setattr(s, key, value)

    return set_


def new_subject(client, headers, **extra):
    response = client.post(
        "/api/workspace/subjects", json={"name": "Algorithms", **extra}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


def upload_pdf(client, headers, subject_id, data):
    return client.post(
        "/api/documents",
        data={"subject_id": subject_id},
        files={"file": ("scan.pdf", data, "application/pdf")},
        headers=headers,
    )


def test_scanned_pdf_is_read_and_indexed(client, student, ai, db) -> None:
    _, alice = student("Alice")
    subject = new_subject(client, alice)
    assert upload_pdf(client, alice, subject["id"], scanned_pdf()).status_code == 202
    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    assert document["status"] == "completed", document["failure_reason"]
    assert document["empty_pages"] == []
    assert len(ai) == 2  # one vision call per scanned page
    chunks = db.conn.execute(
        "select content from document_chunks where document_id = %s", (document["id"],)
    ).fetchall()
    assert "Dijkstra" in chunks[0]["content"]


def test_pdf_with_no_text_and_no_scans_is_refused(client, student, ai) -> None:
    _, alice = student("Alice")
    subject = new_subject(client, alice)
    response = upload_pdf(client, alice, subject["id"], make_pdf([[], []]))
    assert response.status_code == 422
    assert "no scanned pages" in response.json()["detail"]


def test_processing_cut_short_by_a_restart_is_resumed(client, student, ai, db, factory) -> None:
    _, alice = student("Alice")
    subject = new_subject(client, alice)
    upload_pdf(client, alice, subject["id"], make_pdf([["Heaps keep the smallest key on top."]]))
    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    # As if the server stopped mid-way an hour ago.
    db.conn.execute(
        "update documents set status = 'processing', processing_started_at = now() - interval "
        "'1 hour' where id = %s",
        (document["id"],),
    )
    assert asyncio.run(ingestion.resume_stalled(factory)) == 1
    row = db.conn.execute(
        "select status, processing_attempts, chunk_count from documents where id = %s",
        (document["id"],),
    ).fetchone()
    assert row["status"] == "completed" and row["processing_attempts"] == 2
    assert row["chunk_count"] == 1  # the retry replaced the chunks instead of adding more

    # After three tries it gives up and tells the student.
    db.conn.execute(
        "update documents set status = 'processing', processing_attempts = 3, "
        "processing_started_at = now() - interval '1 hour' where id = %s",
        (document["id"],),
    )
    assert asyncio.run(ingestion.resume_stalled(factory)) == 0
    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    assert document["status"] == "failed"
    assert "Try uploading it again" in document["failure_reason"]


def test_deleted_files_are_queued_for_removal_from_storage(client, student, ai, db) -> None:
    _, alice = student("Alice")
    subject = new_subject(client, alice)
    upload_pdf(client, alice, subject["id"], make_pdf([["Graphs"]]))
    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    db.conn.execute(
        "update document_files set data = null, storage_path = 'documents/x/a.pdf' "
        "where document_id = %s",
        (document["id"],),
    )
    # Deleting the subject removes the document and its file row through the foreign keys.
    assert (
        client.delete(f"/api/workspace/subjects/{subject['id']}", headers=alice).status_code == 204
    )
    queued = db.conn.execute("select path from storage_trash").fetchall()
    assert {"path": "documents/x/a.pdf"} in queued


def test_subjects_keep_their_colour_and_class_times(client, student) -> None:
    _, alice = student("Alice")
    slot = {"day": "Monday", "time": "09:00", "room": "B-12", "type": "Lecture"}
    created = new_subject(client, alice, color="bg-rose-500", schedule=[slot])
    assert created["color"] == "bg-rose-500" and created["schedule"] == [slot]
    [listed] = client.get("/api/workspace/subjects", headers=alice).json()
    assert listed["schedule"] == [slot]


def test_phone_number_is_checked_and_needed_for_sms(client, student, settings) -> None:
    settings(twilio_account_sid="AC1", twilio_auth_token="t", twilio_sms_from="+15550001111")  # noqa: S106
    _, alice = student("Alice")
    reminder = {"message": "Revise", "due_at": "2099-01-01T09:00:00+05:00", "channel": "sms"}
    response = client.post("/api/notifications/reminders", json=reminder, headers=alice)
    assert response.status_code == 422 and "phone number" in response.json()["detail"]

    bad = client.patch(
        "/api/notifications/preferences", json={"phone": "0300 1234567"}, headers=alice
    )
    assert bad.status_code == 422
    good = client.patch(
        "/api/notifications/preferences", json={"phone": "+92 300-1234567"}, headers=alice
    )
    assert good.json()["phone"] == "+923001234567"
    assert (
        client.post("/api/notifications/reminders", json=reminder, headers=alice).status_code == 201
    )


def test_push_subscriptions_belong_to_one_student_per_browser(client, student, settings) -> None:
    settings(vapid_public_key="pub", vapid_private_key="priv", vapid_subject="mailto:a@b.c")
    _, alice = student("Alice")
    _, bob = student("Bob")
    browser = {
        "endpoint": "https://push.example/abc",
        "keys": {"p256dh": "k" * 20, "auth": "a" * 8},
    }
    assert (
        client.post("/api/notifications/push/subscribe", json=browser, headers=alice).status_code
        == 204
    )
    prefs = client.get("/api/notifications/preferences", headers=alice).json()
    assert prefs["push_devices"] == 1 and prefs["push_public_key"] == "pub"

    # Bob signs in on the same computer: the browser now notifies Bob, not Alice.
    client.post("/api/notifications/push/subscribe", json=browser, headers=bob)
    assert client.get("/api/notifications/preferences", headers=alice).json()["push_devices"] == 0
    client.post(
        "/api/notifications/push/unsubscribe", json={"endpoint": browser["endpoint"]}, headers=bob
    )
    assert client.get("/api/notifications/preferences", headers=bob).json()["push_devices"] == 0


def test_students_can_rename_themselves(client, student) -> None:
    _, alice = student("Alice")
    response = client.patch("/api/auth/me", json={"full_name": "  Alice Ahmed "}, headers=alice)
    assert response.json()["full_name"] == "Alice Ahmed"


def test_account_deletion_uses_the_admin_api(client, student, settings, monkeypatch) -> None:
    uid, alice = student("Alice")
    settings(supabase_service_role_key="")
    assert client.delete("/api/auth/account", headers=alice).status_code == 503

    settings(supabase_service_role_key="service-key")
    called: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        called.append(f"{request.method} {request.url.path}")
        return httpx.Response(200, json={})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        auth_router.httpx,
        "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(handler)),
    )
    assert client.delete("/api/auth/account", headers=alice).status_code == 204
    assert called == [f"DELETE /auth/v1/admin/users/{uid}"]


def test_weekly_email_goes_out_once_on_sunday_evening(
    client, student, settings, factory, db
) -> None:
    settings(n8n_webhook_url="https://n8n.example/hook", n8n_webhook_secret="s")  # noqa: S106
    _, alice = student("Alice")
    prefs = client.patch(
        "/api/notifications/preferences", json={"weekly_email": True}, headers=alice
    )
    assert prefs.json()["weekly_email"] is True
    sent: list[bytes] = []

    async def send(url, body, headers):
        sent.append(body)
        return httpx.Response(200)

    sunday_evening = datetime(2026, 11, 22, 14, 0, tzinfo=UTC)  # 19:00 in Karachi
    assert asyncio.run(weekly.send_due(factory, now=sunday_evening, send=send)) >= 1
    assert any(b"Hi Alice" in b and b'"event": "weekly_summary"' in b for b in sent)
    # Not again the same week.
    sent.clear()
    asyncio.run(weekly.send_due(factory, now=sunday_evening, send=send))
    assert not any(b"Hi Alice" in b for b in sent)


def test_photo_and_study_goal_are_kept_on_the_account(client, student) -> None:
    _, alice = student("Alice")
    photo = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
    response = client.patch(
        "/api/auth/me", json={"avatar_url": photo, "study_goal_days": 6}, headers=alice
    )
    assert response.status_code == 200
    me = client.get("/api/auth/me", headers=alice).json()
    assert me["avatar_url"] == photo and me["study_goal_days"] == 6

    # Only small images, only real goals.
    bad = client.patch("/api/auth/me", json={"avatar_url": "javascript:alert(1)"}, headers=alice)
    assert bad.status_code == 422
    assert (
        client.patch("/api/auth/me", json={"study_goal_days": 9}, headers=alice).status_code == 422
    )

    removed = client.patch("/api/auth/me", json={"remove_avatar": True}, headers=alice).json()
    assert removed["avatar_url"] is None and removed["study_goal_days"] == 6
