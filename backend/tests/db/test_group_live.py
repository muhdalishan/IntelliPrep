"""Study groups as a live space: replies, reactions, saving shared items to your own subjects,
and the live connection used for instant chat, presence and video meetings."""

from typing import Annotated

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool
from starlette.websockets import WebSocketDisconnect

from app.core import daily, llm
from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user
from app.db.session import get_sessionmaker, get_user_db, user_session
from app.main import app
from app.modules.groups import live
from tests.db.test_rag_api import fake_vector
from tests.test_documents import make_pdf


@pytest.fixture
def factory(pg_uri):
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    return async_sessionmaker(engine, expire_on_commit=False)


@pytest.fixture
def client(factory, monkeypatch):
    async def test_db(user: Annotated[CurrentUser, Depends(get_current_user)]):
        async with user_session(factory, user) as session:
            yield session

    app.dependency_overrides[get_user_db] = test_db
    app.dependency_overrides[get_sessionmaker] = lambda: factory
    monkeypatch.setattr(live, "get_sessionmaker", lambda: factory)
    # The client is used as a context manager (so the live sockets share its event loop), which
    # runs startup; keep the background loops out of it.
    monkeypatch.setattr(get_settings(), "scheduler_enabled", False)
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def people(db, make_token):
    def make(name):
        uid = db.new_user(name)
        token = make_token(sub=str(uid))
        return {"id": str(uid), "token": token, "h": {"Authorization": f"Bearer {token}"}}

    return make


@pytest.fixture
def group(client, people):
    alice, bob, carol = people("Alice"), people("Bob"), people("Carol")
    created = client.post("/api/groups", json={"name": "DSA crew"}, headers=alice["h"]).json()
    client.post("/api/groups/join", json={"invite_code": created["invite_code"]}, headers=bob["h"])
    return created["id"], alice, bob, carol


def post(client, gid, who, body, **extra):
    response = client.post(
        f"/api/groups/{gid}/messages", json={"body": body, **extra}, headers=who["h"]
    )
    assert response.status_code == 201, response.text
    return response.json()


# Replies and reactions -------------------------------------------------------------------


def test_replies_show_what_they_answer(client, group) -> None:
    gid, alice, bob, _ = group
    question = post(client, gid, alice, "Is Dijkstra greedy?")
    answer = post(
        client, gid, bob, "Yes, it always takes the closest node.", reply_to=question["id"]
    )
    assert answer["reply_to"] == {
        "id": question["id"],
        "author": "Alice",
        "excerpt": "Is Dijkstra greedy?",
    }
    listed = client.get(f"/api/groups/{gid}/messages", headers=alice["h"]).json()
    assert listed[-1]["reply_to"]["excerpt"] == "Is Dijkstra greedy?"

    # Deleting the original leaves the reply readable.
    client.delete(f"/api/groups/{gid}/messages/{question['id']}", headers=alice["h"])
    [left] = client.get(f"/api/groups/{gid}/messages", headers=bob["h"]).json()
    assert left["reply_to"] is None


def test_replies_must_be_in_the_same_group(client, group, people) -> None:
    gid, alice, _, _ = group
    other = client.post("/api/groups", json={"name": "Other"}, headers=alice["h"]).json()
    elsewhere = post(client, other["id"], alice, "hi")
    response = client.post(
        f"/api/groups/{gid}/messages",
        json={"body": "x", "reply_to": elsewhere["id"]},
        headers=alice["h"],
    )
    assert response.status_code == 422


def test_reactions_toggle_and_only_members_react(client, group) -> None:
    gid, alice, bob, carol = group
    message = post(client, gid, alice, "Exam moved to Friday")
    url = f"/api/groups/{gid}/messages/{message['id']}/reactions"
    assert client.post(url, json={"emoji": "👍"}, headers=bob["h"]).json() == [
        {"emoji": "👍", "user_ids": [bob["id"]]}
    ]
    both = client.post(url, json={"emoji": "👍"}, headers=alice["h"]).json()
    assert both[0]["user_ids"] == [bob["id"], alice["id"]]
    # Reacting again with the same emoji takes it back.
    assert client.post(url, json={"emoji": "👍"}, headers=bob["h"]).json()[0]["user_ids"] == [
        alice["id"]
    ]
    assert client.post(url, json={"emoji": "👍"}, headers=carol["h"]).status_code in (403, 404)
    listed = client.get(f"/api/groups/{gid}/messages", headers=bob["h"]).json()
    assert listed[0]["reactions"] == [{"emoji": "👍", "user_ids": [alice["id"]]}]


# Saving shared items ---------------------------------------------------------------------


@pytest.fixture
def ai(monkeypatch):
    async def fake_embed(texts):
        return [fake_vector(t) for t in texts]

    monkeypatch.setattr(llm, "embed", fake_embed)


def subject(client, who, name="Algorithms"):
    return client.post("/api/workspace/subjects", json={"name": name}, headers=who["h"]).json()


def share_message(client, gid, who, resource, db):
    """A chat message carrying a shared snapshot (as /messages/share stores it)."""
    message = post(client, gid, who, "sharing")
    db.conn.execute(
        "update group_messages set resource = %s::jsonb where id = %s",
        (__import__("json").dumps(resource), message["id"]),
    )
    return message


def test_save_a_shared_deck_quiz_and_summary(client, group, db) -> None:
    gid, alice, bob, _ = group
    mine = subject(client, bob)
    deck = share_message(
        client,
        gid,
        alice,
        {"kind": "deck", "title": "Graphs", "cards": [{"front": "BFS", "back": "Uses a queue"}]},
        db,
    )
    quiz = share_message(
        client,
        gid,
        alice,
        {
            "kind": "quiz",
            "title": "Graphs quiz",
            "questions": [
                {
                    "question": "BFS uses?",
                    "options": ["Stack", "Queue", "Heap", "Tree"],
                    "correct_index": 1,
                    "explanation": "FIFO order",
                    "topic": "BFS",
                }
            ],
        },
        db,
    )
    summary = share_message(
        client,
        gid,
        alice,
        {"kind": "summary", "title": "Graphs in brief", "content": "BFS and DFS."},
        db,
    )
    for message, kind in ((deck, "deck"), (quiz, "quiz"), (summary, "summary")):
        saved = client.post(
            f"/api/groups/{gid}/messages/{message['id']}/save",
            json={"subject_id": mine["id"]},
            headers=bob["h"],
        )
        assert saved.status_code == 201, saved.text
        assert saved.json()["kind"] == kind

    decks = client.get(f"/api/flashcards/decks?subject_id={mine['id']}", headers=bob["h"])
    assert decks.status_code == 200 and decks.json()[0]["title"] == "Graphs"
    quizzes = client.get(f"/api/quiz/quizzes?subject_id={mine['id']}", headers=bob["h"]).json()
    assert quizzes[0]["title"] == "Graphs quiz"
    summaries = client.get(f"/api/summary/saved?subject_id={mine['id']}", headers=bob["h"]).json()
    assert summaries[0]["content"] == "BFS and DFS."


def test_save_a_shared_pdf_to_a_subject(client, group, ai) -> None:
    gid, alice, bob, _ = group
    mine = subject(client, bob)
    sent = client.post(
        f"/api/groups/{gid}/messages/files",
        files=[
            (
                "files",
                (
                    "heaps.pdf",
                    make_pdf([["Heaps keep the smallest key on top."]]),
                    "application/pdf",
                ),
            )
        ],
        headers=alice["h"],
    ).json()
    saved = client.post(
        f"/api/groups/{gid}/messages/{sent['id']}/save",
        json={"subject_id": mine["id"], "attachment_id": sent["attachments"][0]["id"]},
        headers=bob["h"],
    )
    assert saved.status_code == 201, saved.text
    [document] = client.get(f"/api/documents?subject_id={mine['id']}", headers=bob["h"]).json()
    assert document["filename"] == "heaps.pdf" and document["status"] == "completed"


def test_saving_needs_your_own_subject_and_membership(client, group, db) -> None:
    gid, alice, bob, carol = group
    alices = subject(client, alice)
    summary = share_message(
        client, gid, alice, {"kind": "summary", "title": "S", "content": "C"}, db
    )
    url = f"/api/groups/{gid}/messages/{summary['id']}/save"
    assert client.post(url, json={"subject_id": alices["id"]}, headers=bob["h"]).status_code == 404
    carols = subject(client, carol)
    assert (
        client.post(url, json={"subject_id": carols["id"]}, headers=carol["h"]).status_code == 404
    )


# Live connection -------------------------------------------------------------------------


def receive_until(socket, kind, limit=10):
    for _ in range(limit):
        event = socket.receive_json()
        if event["type"] == kind:
            return event
    raise AssertionError(f"no {kind} event")


def test_only_members_can_connect(client, group) -> None:
    gid, _, _, carol = group
    with client.websocket_connect(f"/api/groups/{gid}/live") as socket:
        socket.send_json({"type": "auth", "token": carol["token"]})
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
    assert closed.value.code == 4401


def test_presence_messages_typing_and_a_meeting(client, group, monkeypatch) -> None:
    gid, alice, bob, _ = group
    url = f"/api/groups/{gid}/live"
    with client.websocket_connect(url) as a, client.websocket_connect(url) as b:
        a.send_json({"type": "auth", "token": alice["token"]})
        me_a = receive_until(a, "welcome")["connection"]
        b.send_json({"type": "auth", "token": bob["token"]})
        me_b = receive_until(b, "welcome")["connection"]
        online = receive_until(a, "presence")
        while len(online["online"]) < 2:
            online = receive_until(a, "presence")
        assert set(online["online"]) == {alice["id"], bob["id"]}

        # A new message reaches the other member straight away.
        sent = post(client, gid, alice, "hello")
        assert receive_until(b, "new_messages")["id"] == sent["id"]

        b.send_json({"type": "typing"})
        assert receive_until(a, "typing")["name"] == "Bob"

        # Alice starts a meeting; Bob sees it and joins with a pass to the group's video room.
        a.send_json({"type": "call_join", "mic": True, "cam": False})
        state = receive_until(b, "call")
        assert state["active"] and state["started_by"] == "Alice"
        assert state["participants"][0]["cam"] is False
        b.send_json({"type": "call_join"})
        state = receive_until(a, "call")
        while len(state["participants"]) < 2:
            state = receive_until(a, "call")
        passes: list[tuple] = []

        async def fake_pass(group_id, participant, name):
            passes.append((str(group_id), participant, name))
            return daily.MeetingPass(url="https://x.daily.co/ip-room", token="tok")  # noqa: S106

        monkeypatch.setattr(daily, "meeting_pass", fake_pass)
        granted = client.post(
            f"/api/groups/{gid}/meeting/pass", json={"connection": me_b}, headers=bob["h"]
        )
        assert granted.json() == {"url": "https://x.daily.co/ip-room", "token": "tok"}
        assert passes == [(gid, me_b, "Bob")]
        # A pass is only for your own connection to this group.
        stolen = client.post(
            f"/api/groups/{gid}/meeting/pass", json={"connection": me_a}, headers=bob["h"]
        )
        assert stolen.status_code == 403

        b.send_json({"type": "call_update", "hand": True})
        state = receive_until(a, "call")
        while not any(p["hand"] for p in state["participants"]):
            state = receive_until(a, "call")

        b.send_json({"type": "call_leave"})
        assert receive_until(a, "call_left")["connection"] == me_b


def test_meetings_say_when_they_are_not_set_up(client, group, monkeypatch) -> None:
    gid, alice, _, _ = group
    monkeypatch.setattr(get_settings(), "daily_api_key", "")
    assert client.get("/api/groups/meeting/status").status_code == 401
    assert client.get("/api/groups/meeting/status", headers=alice["h"]).json() == {"enabled": False}
    with client.websocket_connect(f"/api/groups/{gid}/live") as a:
        a.send_json({"type": "auth", "token": alice["token"]})
        me = receive_until(a, "welcome")["connection"]
        missing = client.post(
            f"/api/groups/{gid}/meeting/pass", json={"connection": me}, headers=alice["h"]
        )
        assert missing.status_code == 503
        assert "aren't set up" in missing.json()["detail"]
