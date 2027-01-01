"""Canvas boards: shared per subject, personal across subjects, safe when two people save at once,
and the all-subjects planner."""

from typing import Annotated

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.security import CurrentUser, get_current_user
from app.db.session import get_sessionmaker, get_user_db, user_session
from app.main import app


@pytest.fixture
def client(pg_uri):
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async def test_db(user: Annotated[CurrentUser, Depends(get_current_user)]):
        async with user_session(factory, user) as session:
            yield session

    app.dependency_overrides[get_user_db] = test_db
    app.dependency_overrides[get_sessionmaker] = lambda: factory
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def students(db, make_token):
    def headers(name):
        uid = db.new_user(name)
        return {"Authorization": f"Bearer {make_token(sub=str(uid))}"}

    return headers("Alice"), headers("Bob"), headers("Carol")


STICKY = {
    "id": "s1",
    "type": "sticky",
    "x": 10,
    "y": 20,
    "w": 200,
    "h": 180,
    "text": "AVL",
    "color": "#fef08a",
}
STROKE = {
    "id": "k1",
    "type": "stroke",
    "tool": "highlighter",
    "points": [0, 0, 5.5, 6.5],
    "color": "#facc15",
    "size": 18,
}


def subject(client, headers, name="DSA"):
    return client.post("/api/workspace/subjects", json={"name": name}, headers=headers).json()["id"]


def boards(client, headers, subject_id=None):
    query = f"?subject_id={subject_id}" if subject_id else ""
    return client.get(f"/api/workspace/boards{query}", headers=headers)


def save(client, headers, board_id, items, base):
    body = {"items": items, "base_version": base}
    return client.put(f"/api/workspace/boards/{board_id}", json=body, headers=headers)


def test_subject_board_is_shared_and_saves_are_versioned(client, students) -> None:
    alice, bob, carol = students
    sid = subject(client, alice)

    [first] = boards(client, alice, sid).json()  # a first board is made on demand
    assert (first["title"], first["item_count"], first["mine"]) == ("Board", 0, True)
    bid = first["id"]

    saved = save(client, alice, bid, [STICKY, STROKE], 0).json()
    assert saved["saved"] is True and saved["canvas"]["version"] == 1
    # Extra fields of each item are kept as they were sent.
    assert saved["canvas"]["items"][1]["points"] == [0, 0, 5.5, 6.5]

    # Bob can't see it until the subject is shared with a group he's in.
    assert client.get(f"/api/workspace/boards/{bid}", headers=bob).status_code == 404
    group = client.post("/api/groups", json={"name": "DSA crew"}, headers=alice).json()
    client.post("/api/groups/join", json={"invite_code": group["invite_code"]}, headers=bob)
    client.post(f"/api/groups/{group['id']}/subjects", json={"subject_id": sid}, headers=alice)
    shared = client.get(f"/api/workspace/boards/{bid}", headers=bob).json()
    assert [i["id"] for i in shared["items"]] == ["s1", "k1"]

    # Bob saves first; Alice's save from the older version is refused, not lost.
    assert save(client, bob, bid, [STICKY], 1).json()["saved"] is True
    stale = save(client, alice, bid, [STICKY, STROKE, {**STICKY, "id": "s2"}], 1).json()
    assert stale["saved"] is False
    assert stale["canvas"]["version"] == 2 and [i["id"] for i in stale["canvas"]["items"]] == ["s1"]

    assert save(client, carol, bid, [], 2).status_code == 404
    assert client.get(f"/api/workspace/boards/{bid}/version", headers=bob).json() == {
        "version": 2,
        "waiting_notes": 0,
    }


def test_a_subject_can_have_a_board_per_chapter(client, students) -> None:
    alice, bob, _ = students
    sid = subject(client, alice)
    group = client.post("/api/groups", json={"name": "DSA crew"}, headers=alice).json()
    client.post("/api/groups/join", json={"invite_code": group["invite_code"]}, headers=bob)
    client.post(f"/api/groups/{group['id']}/subjects", json={"subject_id": sid}, headers=alice)

    [first] = boards(client, alice, sid).json()
    ch1 = client.post(
        "/api/workspace/boards", json={"subject_id": sid, "title": " Chapter 1 "}, headers=alice
    )
    assert ch1.status_code == 201 and ch1.json()["title"] == "Chapter 1"
    ch2 = client.post(
        "/api/workspace/boards", json={"subject_id": sid, "title": "Chapter 2"}, headers=bob
    ).json()
    save(
        client,
        bob,
        ch2["id"],
        [
            {
                "id": "i1",
                "type": "image",
                "src": "data:image/png;base64,AAAA",
                "x": 0,
                "y": 0,
                "w": 9,
                "h": 9,
                "frame": "none",
            }
        ],
        0,
    )

    listed = boards(client, alice, sid).json()
    assert [b["title"] for b in listed] == ["Board", "Chapter 1", "Chapter 2"]
    # The boards page gets a sketch of each board without picture data.
    assert listed[2]["item_count"] == 1 and listed[2]["preview"][0]["src"] == ""
    assert [b["mine"] for b in listed] == [True, True, False]

    renamed = client.patch(
        f"/api/workspace/boards/{first['id']}", json={"title": "Overview"}, headers=bob
    )
    assert renamed.json()["title"] == "Overview"

    # Bob made Chapter 2, so he can delete it; Alice owns the subject, so she can delete any.
    assert (
        client.delete(f"/api/workspace/boards/{ch1.json()['id']}", headers=bob).status_code == 403
    )
    assert client.delete(f"/api/workspace/boards/{ch2['id']}", headers=bob).status_code == 204
    assert (
        client.delete(f"/api/workspace/boards/{ch1.json()['id']}", headers=alice).status_code == 204
    )
    # The last board stays.
    assert client.delete(f"/api/workspace/boards/{first['id']}", headers=alice).status_code == 409
    assert [b["title"] for b in boards(client, alice, sid).json()] == ["Overview"]


def test_personal_boards_belong_to_one_student(client, students) -> None:
    alice, bob, _ = students
    [mine] = boards(client, alice).json()
    assert mine["title"] == "My board" and mine["subject_id"] is None
    assert save(client, alice, mine["id"], [STICKY], 0).json()["saved"] is True
    client.post("/api/workspace/boards", json={"title": "Revision plan"}, headers=alice)
    assert [b["title"] for b in boards(client, alice).json()] == ["My board", "Revision plan"]

    [bobs] = boards(client, bob).json()
    assert bobs["id"] != mine["id"] and bobs["item_count"] == 0
    assert client.get(f"/api/workspace/boards/{mine['id']}", headers=bob).status_code == 404


def test_old_board_notes_become_stickies_on_the_first_board(client, students) -> None:
    alice, _, _ = students
    sid = subject(client, alice)
    note = {"content": "Revise heaps", "color": "bg-pink-200", "x": 40, "y": 50}
    assert (
        client.post(f"/api/workspace/subjects/{sid}/notes", json=note, headers=alice).status_code
        == 201
    )

    [first] = boards(client, alice, sid).json()
    board = client.get(f"/api/workspace/boards/{first['id']}", headers=alice).json()
    [sticky] = board["items"]
    assert (sticky["type"], sticky["text"], sticky["color"], sticky["x"]) == (
        "sticky",
        "Revise heaps",
        "#fbcfe8",
        40,
    )
    assert board["version"] == 1
    # Moved over once, not again; a note Ollie adds later shows up in the version check.
    assert client.get(f"/api/workspace/subjects/{sid}/notes", headers=alice).json() == []
    client.post(f"/api/workspace/subjects/{sid}/notes", json=note, headers=alice)
    assert (
        client.get(f"/api/workspace/boards/{first['id']}/version", headers=alice).json()[
            "waiting_notes"
        ]
        == 1
    )
    assert (
        len(client.get(f"/api/workspace/boards/{first['id']}", headers=alice).json()["items"]) == 2
    )


def test_bad_items_are_rejected(client, students) -> None:
    alice, _, _ = students
    [mine] = boards(client, alice).json()
    assert save(client, alice, mine["id"], [{"id": "x", "type": "video"}], 0).status_code == 422
    huge = [{"id": "i1", "type": "image", "src": "data:image/jpeg;base64," + "A" * 8_100_000}]
    assert save(client, alice, mine["id"], huge, 0).status_code == 413


def test_planner_lists_tasks_from_every_subject(client, students) -> None:
    alice, bob, _ = students
    dsa, os_ = subject(client, alice, "DSA"), subject(client, alice, "OS")
    client.post(f"/api/workspace/subjects/{dsa}/tasks", json={"title": "AVL"}, headers=alice)
    client.post(f"/api/workspace/subjects/{os_}/tasks", json={"title": "Paging"}, headers=alice)
    tasks = client.get("/api/workspace/tasks", headers=alice).json()
    assert sorted((t["title"], t["subject_id"]) for t in tasks) == sorted(
        [("AVL", dsa), ("Paging", os_)]
    )
    assert client.get("/api/workspace/tasks", headers=bob).json() == []
