"""Every table, checked at once: a stranger sees and changes nothing of another student's.

The per-feature tests check each API. This sweep checks the database itself, so a new table that
forgets row-level security, or a policy that is too wide, fails here even before it has an API.
Alice gets a full account (the demo seed, an indexed document, a group with a message and a
shared subject); Bob is a stranger; Carol is in Alice's group.
"""

import asyncio
from typing import Annotated

import psycopg
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from psycopg import sql
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core import llm
from app.core.security import CurrentUser, get_current_user
from app.db.session import get_sessionmaker, get_user_db, user_session
from app.main import app
from app.scripts.seed_demo import seed

# Only about the student themself, never shared with a group.
PERSONAL = [
    "ai_usage",
    "attempt_answers",
    "flashcard_reviews",
    "notification_log",
    "push_subscriptions",
    "quiz_attempts",
    "reminders",
    "weak_topics",
]


@pytest.fixture
def factory(pg_uri):
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    return async_sessionmaker(engine, expire_on_commit=False)


@pytest.fixture
def client(factory, monkeypatch):
    async def fake_embed(texts):
        return [[0.1] * 1024 for _ in texts]

    monkeypatch.setattr(llm, "embed", fake_embed)

    async def test_db(user: Annotated[CurrentUser, Depends(get_current_user)]):
        async with user_session(factory, user) as session:
            yield session

    app.dependency_overrides[get_user_db] = test_db
    app.dependency_overrides[get_sessionmaker] = lambda: factory
    yield TestClient(app)
    app.dependency_overrides.clear()


def public_tables(db) -> list[str]:
    rows = db.conn.execute(
        "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace "
        "where n.nspname = 'public' and c.relkind = 'r' order by 1"
    ).fetchall()
    return [row["relname"] for row in rows]


def visible(conn, table: str) -> int:
    with conn.transaction():
        try:
            query = sql.SQL("select count(*) as n from {}").format(sql.Identifier("public", table))
            return conn.execute(query).fetchone()["n"]
        except psycopg.errors.InsufficientPrivilege:
            raise _NoAccess from None


class _NoAccess(Exception):
    pass


def count_or_zero(conn, table: str) -> int:
    try:
        return visible(conn, table)
    except _NoAccess:
        return 0


def test_every_table_has_row_level_security(db) -> None:
    unprotected = db.conn.execute(
        "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace "
        "where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity"
    ).fetchall()
    assert [row["relname"] for row in unprotected] == []


def test_strangers_and_group_mates_see_only_what_they_should(client, factory, db, make_token):
    alice, bob, carol = db.new_user("Alice"), db.new_user("Bob"), db.new_user("Carol")

    def auth(uid):
        return {"Authorization": f"Bearer {make_token(sub=str(uid))}"}

    email = db.conn.execute("select email from profiles where id = %s", (alice,)).fetchone()
    asyncio.run(seed(email["email"], None, factory))
    subjects = client.get("/api/workspace/subjects", headers=auth(alice)).json()
    dsa = next(s for s in subjects if s["name"].startswith("Data Structures"))
    uploaded = client.post(
        "/api/documents",
        data={"subject_id": dsa["id"]},
        files={"file": ("notes.txt", b"AVL trees rotate to stay balanced.", "text/plain")},
        headers=auth(alice),
    )
    assert uploaded.status_code == 202
    group = client.post("/api/groups", json={"name": "Study crew"}, headers=auth(alice)).json()
    client.post(
        f"/api/groups/{group['id']}/subjects", json={"subject_id": dsa["id"]}, headers=auth(alice)
    )
    client.post(f"/api/groups/{group['id']}/messages", json={"body": "Hi"}, headers=auth(alice))
    joined = client.post(
        "/api/groups/join", json={"invite_code": group["invite_code"]}, headers=auth(carol)
    )
    assert joined.status_code == 200

    tables = public_tables(db)
    filled = {
        t
        for t in tables
        if db.conn.execute(
            sql.SQL("select exists (select 1 from {}) as e").format(sql.Identifier("public", t))
        ).fetchone()["e"]
    }
    # The sweep only means something if Alice's account really reaches most tables.
    assert len(filled) >= 20, sorted(set(tables) - filled)

    with db.as_user(bob) as conn:
        seen = {t: count_or_zero(conn, t) for t in tables}
    assert seen.pop("profiles") == 1  # only his own
    assert {t: n for t, n in seen.items() if n} == {}

    # Bob can't change or delete Alice's rows either: nothing he can see, nothing he can touch.
    with db.as_user(bob) as conn:
        for table in ("subjects", "flashcards", "documents", "reminders", "study_groups"):
            with conn.transaction():
                try:
                    gone = conn.execute(
                        sql.SQL("delete from {} returning 1").format(
                            sql.Identifier("public", table)
                        )
                    ).fetchall()
                except psycopg.errors.InsufficientPrivilege:
                    gone = []
            assert gone == [], table
    # Alice still has all three seeded subjects (other tests may leave subjects of their own).
    left = db.conn.execute("select count(*) as n from subjects where user_id = %s", (alice,))
    assert left.fetchone()["n"] == 3

    # Carol shares a group with Alice: she sees the shared subject, never Alice's own records.
    with db.as_user(carol) as conn:
        names = [r["name"] for r in conn.execute("select name from subjects").fetchall()]
        personal = {t: count_or_zero(conn, t) for t in PERSONAL if t in tables}
    assert names == [dsa["name"]]
    assert {t: n for t, n in personal.items() if n} == {}
