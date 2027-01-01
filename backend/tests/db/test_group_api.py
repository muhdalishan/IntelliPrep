"""The groups and shared workspace API end to end, as three different students."""

from typing import Annotated

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.security import CurrentUser, get_current_user
from app.db.session import get_user_db, user_session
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
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def students(db, make_token):
    def headers(name):
        uid = db.new_user(name)
        return {"Authorization": f"Bearer {make_token(sub=str(uid))}"}

    return headers("Alice"), headers("Bob"), headers("Carol")


def test_two_students_collaborate_on_a_shared_subject(client, students) -> None:
    alice, bob, carol = students

    subject = client.post(
        "/api/workspace/subjects",
        json={"name": "Data Structures", "exam_date": "2026-11-16"},
        headers=alice,
    ).json()
    group = client.post("/api/groups", json={"name": "DS Midterm Crew"}, headers=alice)
    assert group.status_code == 201
    group = group.json()
    assert group["role"] == "lead" and len(group["invite_code"]) == 8

    joined = client.post(
        "/api/groups/join", json={"invite_code": group["invite_code"].lower()}, headers=bob
    )
    assert joined.status_code == 200
    assert [m["full_name"] for m in joined.json()["members"]] == ["Alice", "Bob"]

    shared = client.post(
        f"/api/groups/{group['id']}/subjects", json={"subject_id": subject["id"]}, headers=alice
    )
    assert shared.status_code == 201
    assert shared.json()["subjects"][0]["shared_by_name"] == "Alice"

    bobs_subjects = client.get("/api/workspace/subjects", headers=bob).json()
    assert [(s["name"], s["owned"], s["shared_in"]) for s in bobs_subjects] == [
        ("Data Structures", False, ["DS Midterm Crew"])
    ]

    task = client.post(
        f"/api/workspace/subjects/{subject['id']}/tasks",
        json={"title": "AVL rotations"},
        headers=bob,
    ).json()
    client.patch(f"/api/workspace/tasks/{task['id']}", json={"status": "learning"}, headers=alice)
    assert (
        client.get(f"/api/workspace/subjects/{subject['id']}/tasks", headers=bob).json()[0][
            "status"
        ]
        == "learning"
    )

    client.post(
        f"/api/workspace/subjects/{subject['id']}/notes",
        json={"content": "Heaps are complete trees"},
        headers=alice,
    )
    assert (
        len(client.get(f"/api/workspace/subjects/{subject['id']}/notes", headers=bob).json()) == 1
    )

    client.post(f"/api/groups/{group['id']}/messages", json={"body": "Library at 5?"}, headers=bob)
    messages = client.get(f"/api/groups/{group['id']}/messages", headers=alice).json()
    assert [(m["author"], m["body"]) for m in messages] == [("Bob", "Library at 5?")]

    # Carol is outside the group
    assert client.get(f"/api/groups/{group['id']}", headers=carol).status_code == 404
    assert client.get(f"/api/groups/{group['id']}/messages", headers=carol).status_code == 404
    assert client.get("/api/workspace/subjects", headers=carol).json() == []
    assert client.get(f"/api/workspace/subjects/{subject['id']}/tasks", headers=carol).json() == []
    assert (
        client.post(
            f"/api/workspace/subjects/{subject['id']}/tasks", json={"title": "x"}, headers=carol
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/groups/{group['id']}/messages", json={"body": "hi"}, headers=carol
        ).status_code
        == 403
    )


def test_workspace_validation_and_missing_member_404(client, students) -> None:
    alice, bob, _ = students
    # Whitespace-only subject names and task titles return 422
    assert (
        client.post("/api/workspace/subjects", json={"name": "   "}, headers=alice).status_code
        == 422
    )
    # Time strings like "10:00 to 11:30" (<=60 chars) are accepted
    created = client.post(
        "/api/workspace/subjects",
        json={
            "name": "  Algorithms  ",
            "schedule": [{"day": "Mon", "time": "10:00 to 11:30", "room": "CS-101"}],
        },
        headers=alice,
    )
    assert created.status_code == 201
    subject = created.json()
    assert subject["name"] == "Algorithms"
    assert subject["schedule"][0]["time"] == "10:00 to 11:30"

    assert (
        client.post(
            f"/api/workspace/subjects/{subject['id']}/tasks",
            json={"title": "   "},
            headers=alice,
        ).status_code
        == 422
    )
    task = client.post(
        f"/api/workspace/subjects/{subject['id']}/tasks",
        json={"title": "  DP  "},
        headers=alice,
    ).json()
    assert task["title"] == "DP"
    assert (
        client.patch(
            f"/api/workspace/tasks/{task['id']}", json={"title": "   "}, headers=alice
        ).status_code
        == 422
    )

    # Lead removing a non-existent member gets 404 (not 403)
    group = client.post("/api/groups", json={"name": "Algo"}, headers=alice).json()
    fake_member = "00000000-0000-0000-0000-000000000001"
    assert (
        client.delete(f"/api/groups/{group['id']}/members/{fake_member}", headers=alice).status_code
        == 404
    )
    # Non-member calling DELETE member gets 404
    assert (
        client.delete(f"/api/groups/{group['id']}/members/{fake_member}", headers=bob).status_code
        == 404
    )
    # Lead removing self gets 403
    alice_id = group["members"][0]["user_id"]
    assert (
        client.delete(f"/api/groups/{group['id']}/members/{alice_id}", headers=alice).status_code
        == 403
    )


def test_task_tags(client, students) -> None:
    alice, bob, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "OS"}, headers=alice).json()
    tasks = f"/api/workspace/subjects/{subject['id']}/tasks"
    exam = {"name": "Exam", "color": "orange"}
    plain = client.post(tasks, json={"title": "Plain"}, headers=alice).json()
    assert plain["tags"] == []
    made = client.post(
        tasks,
        json={"title": "Tagged", "tags": [{"name": " exam ", "color": "blue"}, exam]},
        headers=alice,
    )
    assert made.status_code == 201
    assert made.json()["tags"] == [exam]  # the same name twice is one tag

    one = f"/api/workspace/tasks/{made.json()['id']}"
    # Moving a task leaves its tags alone; an empty list clears them.
    moved = client.patch(one, json={"status": "learning"}, headers=alice).json()
    assert (moved["status"], moved["tags"]) == ("learning", [exam])
    everything = client.get("/api/workspace/tasks", headers=alice).json()
    assert {t["title"]: t["tags"] for t in everything} == {"Plain": [], "Tagged": [exam]}
    assert client.patch(one, json={"tags": []}, headers=bob).status_code == 404
    assert client.patch(one, json={"tags": []}, headers=alice).json()["tags"] == []

    for bad in (
        [{"name": "x", "color": "url(evil)"}],
        [{"name": "  ", "color": "blue"}],
        [{"name": "a" * 25, "color": "blue"}],
        [{"name": str(n), "color": "blue"} for n in range(6)],
    ):
        assert (
            client.post(tasks, json={"title": "t", "tags": bad}, headers=alice).status_code == 422
        )


def test_tasks_work_before_the_tags_column_exists(client, students, monkeypatch) -> None:
    from app.modules.workspace import router

    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "DB"}, headers=alice).json()
    tasks = f"/api/workspace/subjects/{subject['id']}/tasks"
    # A row without the key is what an older database gives back.
    monkeypatch.setattr(
        router, "TASK_COLUMNS", router.TASK_COLUMNS.replace("-> 'tags'", "-> 'not_there'")
    )
    made = client.post(tasks, json={"title": "Old database"}, headers=alice)
    assert made.status_code == 201
    assert made.json()["tags"] == []
    assert client.get(tasks, headers=alice).json()[0]["tags"] == []


def test_clear_errors_for_wrong_code_and_someone_elses_subject(client, students) -> None:
    alice, bob, _ = students
    wrong = client.post("/api/groups/join", json={"invite_code": "NOPE1234"}, headers=bob)
    assert wrong.status_code == 404
    assert wrong.json()["detail"] == "No group has that invite code"

    subject = client.post(
        "/api/workspace/subjects", json={"name": "Calculus II"}, headers=alice
    ).json()
    group = client.post("/api/groups", json={"name": "Calc"}, headers=bob).json()
    attempt = client.post(
        f"/api/groups/{group['id']}/subjects", json={"subject_id": subject["id"]}, headers=bob
    )
    assert attempt.status_code == 403


def test_member_cannot_unshare_or_remove_others_but_can_leave(client, students) -> None:
    alice, bob, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "Physics"}, headers=alice).json()
    group = client.post("/api/groups", json={"name": "Phys"}, headers=alice).json()
    client.post("/api/groups/join", json={"invite_code": group["invite_code"]}, headers=bob)
    client.post(
        f"/api/groups/{group['id']}/subjects", json={"subject_id": subject["id"]}, headers=alice
    )

    assert (
        client.delete(
            f"/api/groups/{group['id']}/subjects/{subject['id']}", headers=bob
        ).status_code
        == 403
    )
    alice_id = client.get(f"/api/groups/{group['id']}", headers=bob).json()["members"][0]["user_id"]
    assert (
        client.delete(f"/api/groups/{group['id']}/members/{alice_id}", headers=bob).status_code
        == 403
    )

    assert client.post(f"/api/groups/{group['id']}/leave", headers=bob).status_code == 204
    assert client.get("/api/groups", headers=bob).json() == []
    assert client.get("/api/workspace/subjects", headers=bob).json() == []
