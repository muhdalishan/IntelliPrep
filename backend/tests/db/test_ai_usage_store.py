"""The daily AI budget is kept in the database, written only by the server."""

import asyncio
from datetime import date

import psycopg
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.usage import DatabaseUsageStore
from app.db.local_dev import MIGRATIONS_DIR, SUPABASE_STANDIN, with_database


def test_usage_adds_up_per_day_and_students_cannot_write_it(pg_uri, db) -> None:
    uid = db.new_user("Alice")
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    store = DatabaseUsageStore(async_sessionmaker(engine, expire_on_commit=False))
    day, me = date(2026, 11, 8), str(uid)

    async def run():
        await store.charge(me, day, "chat", "gpt-5.4-mini", 1200, 900, 1)
        await store.charge(me, day, "chat", "gpt-5.4-mini", 800, 600, 1)
        await store.charge(me, day, "live", "gpt-realtime-mini", 0, 0, 0, seconds=20)
        await store.charge(me, date(2026, 11, 9), "chat", "gpt-5.4-mini", 50, 40, 1)
        return await store.spent_on(me, day), await store.spent_on(me, date(2026, 1, 1))

    assert asyncio.run(run()) == (1500, 0)
    with db.as_user(uid) as conn:
        assert conn.execute(
            "select tokens, cost_micros, requests from ai_usage where day = %s", (day,)
        ).fetchone() == {
            "tokens": 2000,
            "cost_micros": 1500,
            "requests": 2,
        }
        detail = conn.execute(
            "select feature, tokens, cost_micros, requests, seconds from ai_usage_detail "
            "where day = %s order by feature",
            (day,),
        ).fetchall()
    assert [tuple(row.values()) for row in detail] == [
        ("chat", 2000, 1500, 2, 0),
        ("live", 0, 0, 0, 20),
    ]
    with db.as_user(db.new_user("Bob")) as conn:
        for table in ("ai_usage", "ai_usage_detail"):
            assert conn.execute(f"select count(*) as n from {table}").fetchone()["n"] == 0  # noqa: S608
    for statement in (
        "update ai_usage set cost_micros = 0",
        "update ai_usage_detail set cost_micros = 0",
        "delete from ai_usage_detail",
        "insert into ai_usage_detail (user_id, day, feature, model) "
        "values (auth.uid(), '2026-01-01', 'chat', 'm')",
        "select * from live_sessions",
        "insert into live_sessions (user_id, model) values (auth.uid(), 'm')",
    ):
        with pytest.raises(psycopg.errors.InsufficientPrivilege), db.as_user(uid) as conn:
            conn.execute(statement)


def test_cost_migration_keeps_old_data_and_the_old_code_working(pg_uri) -> None:
    """Amounts admins gave in tokens become money, and writes that know only tokens still work."""
    name = "before_ai_cost"
    with psycopg.connect(pg_uri, autocommit=True) as conn:
        conn.execute(f"create database {name}")
    with psycopg.connect(with_database(pg_uri, name), autocommit=True) as conn:
        conn.execute(SUPABASE_STANDIN)
        *earlier, cost = [
            path
            for path in sorted(MIGRATIONS_DIR.glob("*.sql"))
            if path.name <= "20270101000000_ai_cost.sql"
        ]
        for path in earlier:
            conn.execute(path.read_text(encoding="utf-8"))
        uid, plain = (
            conn.execute(
                "insert into auth.users (id, email) values (gen_random_uuid(), %s) returning id",
                (email,),
            ).fetchone()[0]
            for email in ("a@x.pk", "b@x.pk")
        )
        conn.execute("insert into ai_credits values (%s, 600000, 30000)", (uid,))
        conn.execute("insert into ai_credits (user_id) values (%s)", (plain,))
        conn.execute("insert into ai_usage values (%s, '2026-12-31', 9000, 3)", (uid,))

        conn.execute(cost.read_text(encoding="utf-8"))

        amounts = "select daily_micros, bonus_micros from ai_credits where user_id = %s"
        assert conn.execute(amounts, (uid,)).fetchone() == (1_000_000, 50_000)
        assert conn.execute(amounts, (plain,)).fetchone() == (None, 0)
        assert conn.execute("select daily_micros from ai_settings").fetchone() == (500_000,)
        conn.execute(
            "insert into ai_usage (user_id, day, tokens, requests) values (%s, '2026-12-31', 5, 1) "
            "on conflict (user_id, day) do update set tokens = ai_usage.tokens + excluded.tokens",
            (uid,),
        )
        used = conn.execute("select tokens, cost_micros from ai_usage").fetchone()
        assert used == (9005, 0)

        # Run a second time by mistake, after an admin gave a new amount and some was spent.
        conn.execute("update ai_credits set daily_micros = null, bonus_micros = 7")
        newest = MIGRATIONS_DIR / "20270101010000_live_subject.sql"
        for path in (newest, cost, newest):
            conn.execute(path.read_text(encoding="utf-8"))
        assert conn.execute(amounts, (uid,)).fetchone() == (None, 7)
        assert conn.execute("select tokens from ai_usage").fetchone() == (9005,)


def test_the_file_for_new_projects_has_every_migration(pg_uri) -> None:
    whole = (MIGRATIONS_DIR.parent / "all_migrations.sql").read_text(encoding="utf-8")
    at = 0
    for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
        at = whole.find(path.read_text(encoding="utf-8").strip(), at)
        assert at > 0, f"{path.name} is missing, changed or out of order in all_migrations.sql"

    with psycopg.connect(pg_uri, autocommit=True) as conn:
        conn.execute("create database from_one_file")
    with psycopg.connect(with_database(pg_uri, "from_one_file"), autocommit=True) as conn:
        conn.execute(SUPABASE_STANDIN)
        conn.execute(whole)
        assert conn.execute("select reported_micros from live_sessions").fetchall() == []
        rights = "select has_table_privilege('authenticated', %s, %s)"
        for table in ("live_sessions", "ai_usage_detail", "ai_usage"):
            assert conn.execute(rights, (table, "insert")).fetchone() == (False,)
