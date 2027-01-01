import asyncio
import json
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from functools import lru_cache
from typing import Annotated, Any
from uuid import uuid4

from fastapi import Depends
from sqlalchemy import event, text
from sqlalchemy.exc import DisconnectionError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.blocks import BLOCKED, refuse_blocked
from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user

# The database can be far away (Supabase is ~70-160 ms per question from Pakistan), so every
# avoidable trip to it is avoided: connections stay open, and are only tested after a rest.
IDLE_SECONDS = 60
WARM_CONNECTIONS = 4


def _test_after_a_rest(engine: AsyncEngine) -> None:
    """Checks a connection is still alive only if it hasn't been used for a while.

    `pool_pre_ping` does it every time, which adds a trip to the database to every request.
    """

    @event.listens_for(engine.sync_engine, "checkin")
    def used(_connection, record) -> None:  # noqa: ANN001
        record.info["used_at"] = time.monotonic()

    @event.listens_for(engine.sync_engine, "checkout")
    def test(connection, record, _proxy) -> None:  # noqa: ANN001
        if time.monotonic() - record.info.get("used_at", time.monotonic()) < IDLE_SECONDS:
            return
        try:
            connection.ping()
        except Exception as exc:
            raise DisconnectionError("The connection was closed while idle") from exc


def from_json(value: Any) -> Any:
    """A json column from a plain SQL query, whether or not the driver already read it."""
    return json.loads(value) if isinstance(value, str) else value


async def warm_up(factory: async_sessionmaker[AsyncSession]) -> None:
    """Opens a few connections before the first student needs them (each takes about a second)."""

    async def open_one() -> None:
        async with factory() as db:
            await db.execute(text("select pg_sleep(0.2)"))  # held, so each opens its own

    await asyncio.gather(*(open_one() for _ in range(WARM_CONNECTIONS)), return_exceptions=True)


def address_for(url: str, vercel: bool) -> str:
    """On Vercel, Supabase's transaction pooler even if the session pooler's address was pasted.

    The session pooler (port 5432) allows 15 connections in total. Vercel runs many copies of the
    API at once, so some requests would be refused. Both take the same login, on another port.
    """
    return url.replace(".pooler.supabase.com:5432", ".pooler.supabase.com:6543") if vercel else url


def connect_args(url: str) -> dict[str, Any]:
    """Supabase's transaction pooler (port 6543) can't keep prepared statements between
    transactions, so nothing may remember them: asyncpg and SQLAlchemy each have a cache.

    The session pooler (port 5432) needs nothing special."""
    if ":6543" not in url:
        return {}
    return {
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
        "prepared_statement_name_func": lambda: f"__ip_{uuid4().hex}__",
    }


@lru_cache
def get_sessionmaker() -> async_sessionmaker[AsyncSession]:
    """Created on first use, so importing the app never connects anywhere."""
    url = get_settings().database_url
    if url == "local":
        from app.db.local_dev import start_local_database

        url = start_local_database()
    url = address_for(url, get_settings().vercel)
    # One long-running server keeps its connections; short-lived Vercel functions hold fewer each.
    # Supabase's session pooler allows 15 in total.
    size = {} if get_settings().vercel else {"pool_size": 10, "max_overflow": 2}
    engine = create_async_engine(url, connect_args=connect_args(url), **size)
    _test_after_a_rest(engine)
    return async_sessionmaker(engine, expire_on_commit=False)


@asynccontextmanager
async def user_session(
    factory: async_sessionmaker[AsyncSession], user: CurrentUser
) -> AsyncIterator[AsyncSession]:
    """One transaction run as `user`: the `authenticated` role with their JWT claims.

    Raises AccountBlocked for a student an admin has blocked."""
    async with factory() as session, session.begin():
        # The settings last until the end of the transaction. All of it goes in one trip.
        opened = await session.execute(
            text(
                "SELECT set_config('role', 'authenticated', true), "
                f"set_config('request.jwt.claims', :claims, true), {BLOCKED}"  # noqa: S608
            ),
            {"claims": json.dumps(user.claims), "uid": user.id},
        )
        refuse_blocked(opened.one()[2])
        yield session


async def get_user_db(
    user: Annotated[CurrentUser, Depends(get_current_user)],
) -> AsyncIterator[AsyncSession]:
    """Database session that runs as the calling user, so Postgres row-level security applies.

    Uses the same contract as Supabase RLS policies (`auth.uid()` reads
    `request.jwt.claims`). Request handlers must use this, never a superuser session.
    """
    async with user_session(get_sessionmaker(), user) as session:
        yield session


UserDb = Annotated[AsyncSession, Depends(get_user_db)]

Sessions = Annotated[async_sessionmaker[AsyncSession], Depends(get_sessionmaker)]
"""The session factory, for handlers that open their own transactions (e.g. before a job)."""


@asynccontextmanager
async def service_session(
    factory: async_sessionmaker[AsyncSession],
) -> AsyncIterator[AsyncSession]:
    """One transaction as the server itself, so row-level security does not apply.

    Only for writes the system makes on a student's behalf, like the ingestion worker saving
    chunks, and only after a user session has checked the student may act on that row. Never use
    it to read data for a response. On Supabase this is the `postgres` connection, which bypasses
    RLS; locally it is the database superuser.
    """
    async with factory() as session, session.begin():
        yield session
