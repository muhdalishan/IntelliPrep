"""The demo seed fills one account so every screen has data, and touches nobody else."""

import asyncio
from typing import Annotated

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.security import CurrentUser, get_current_user
from app.db.session import get_sessionmaker, get_user_db, user_session
from app.main import app
from app.scripts.seed_demo import SUBJECTS, seed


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


def test_seed_fills_the_demo_account_only(client, factory, db, make_token) -> None:
    demo = db.new_user("Demo")
    other = db.new_user("Other")
    email = db.conn.execute("select email from profiles where id = %s", (demo,)).fetchone()["email"]
    as_demo = {"Authorization": f"Bearer {make_token(sub=str(demo))}"}
    as_other = {"Authorization": f"Bearer {make_token(sub=str(other))}"}
    client.post("/api/workspace/subjects", json={"name": "Mine"}, headers=as_other)

    # Twice: running it again replaces the data instead of doubling it.
    asyncio.run(seed(email.upper(), None, factory))
    assert asyncio.run(seed(email, None, factory)) == demo

    subjects = client.get("/api/workspace/subjects", headers=as_demo).json()
    assert sorted(s["name"] for s in subjects) == sorted(s["name"] for s in SUBJECTS)
    dsa = next(s for s in subjects if s["name"].startswith("Data Structures"))
    assert dsa["exam_date"] and len(dsa["schedule"]) == 2

    predictions = client.get(
        f"/api/exam-guess/predictions?subject_id={dsa['id']}", headers=as_demo
    ).json()
    assert predictions["topics"][0]["topic_name"] == "AVL tree rotations"
    detail = client.get(
        f"/api/exam-guess/predictions/1?subject_id={dsa['id']}", headers=as_demo
    ).json()
    assert [q["year"] for q in detail["questions"]] == [2025, 2024, 2023]

    dashboard = client.get("/api/dashboard", headers=as_demo)
    assert dashboard.status_code == 200

    assert [s["name"] for s in client.get("/api/workspace/subjects", headers=as_other).json()] == [
        "Mine"
    ]


def test_seed_refuses_an_unknown_account(factory, db) -> None:
    with pytest.raises(SystemExit, match="Sign up in the app first"):
        asyncio.run(seed("nobody@example.com", None, factory))
