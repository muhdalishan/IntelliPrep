"""Abuse protection for AI features: a per-minute rate limit and a daily token budget.

Every AI endpoint depends on `ai_quota`: it refuses the request (429) when the student has made
too many AI requests in the last minute or used up today's tokens, and afterwards records the
tokens the request used. llm.py adds each call's token count to the meter of the request (or
background job) it runs in, so the budget counts what the AI provider actually bills.

The rate limit is kept in memory per API process (Redis replaces it when there are several,
IP-21); the daily budget is stored in the database (ai_usage) so it holds across processes and
restarts. Admins can give a student their own daily amount, extra credits for when it runs out,
or pause their AI (ai_credits, see modules/admin). "Today" is the date in
Pakistan, so the budget resets at midnight there.
"""

import time
from collections import defaultdict, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Protocol

from fastapi import Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user
from app.core.streaks import local_today
from app.db.session import get_sessionmaker

WINDOW_SECONDS = 60
# What the admin panel calls one credit.
TOKENS_PER_CREDIT = 1000

_meter: ContextVar[list[int] | None] = ContextVar("ai_usage_meter", default=None)


def record_tokens(tokens: int) -> None:
    """Called by llm.py after every AI call; counts toward whoever is metering right now."""
    meter = _meter.get()
    if meter is not None and tokens > 0:
        meter.append(tokens)


@dataclass(frozen=True)
class Plan:
    """What a student may use: tokens per day, extra tokens after that, and whether AI is paused."""

    daily: int
    bonus: int = 0
    paused: bool = False


PLAN = text(
    "select coalesce(c.daily_tokens, s.daily_tokens, cast(:default as bigint)) as daily, "
    "coalesce(c.bonus_tokens, 0) as bonus, coalesce(c.paused, false) as paused "
    "from (select 1) one left join ai_settings s on true "
    "left join ai_credits c on c.user_id = :uid"
)


class UsageStore(Protocol):
    async def plan(self, user_id: str) -> Plan: ...
    async def tokens_on(self, user_id: str, day: date) -> int: ...
    async def add(self, user_id: str, day: date, tokens: int, requests: int) -> None: ...


class DatabaseUsageStore:
    def __init__(self, factory: async_sessionmaker[AsyncSession]):
        self.factory = factory

    async def tokens_on(self, user_id: str, day: date) -> int:
        async with self.factory() as db:
            value = await db.execute(
                text("select tokens from ai_usage where user_id = :uid and day = :day"),
                {"uid": user_id, "day": day},
            )
            return value.scalar() or 0

    async def _plan(self, db: AsyncSession, user_id: str) -> Plan:
        row = await db.execute(
            PLAN, {"uid": user_id, "default": get_settings().ai_daily_token_budget}
        )
        return Plan(**row.mappings().one())

    async def plan(self, user_id: str) -> Plan:
        async with self.factory() as db:
            return await self._plan(db, user_id)

    async def add(self, user_id: str, day: date, tokens: int, requests: int) -> None:
        async with self.factory() as db, db.begin():
            total = await db.execute(
                text(
                    "insert into ai_usage (user_id, day, tokens, requests) "
                    "values (:uid, :day, :tokens, :requests) on conflict (user_id, day) do update "
                    "set tokens = ai_usage.tokens + excluded.tokens, "
                    "requests = ai_usage.requests + excluded.requests returning tokens"
                ),
                {"uid": user_id, "day": day, "tokens": tokens, "requests": requests},
            )
            # Whatever this request used beyond the day's amount comes out of the extra credits.
            after = total.scalar_one()
            daily = (await self._plan(db, user_id)).daily
            beyond = max(0, after - daily) - max(0, after - tokens - daily)
            if beyond:
                await db.execute(
                    text(
                        "update ai_credits set bonus_tokens = greatest(0, bonus_tokens - :beyond) "
                        "where user_id = :uid"
                    ),
                    {"uid": user_id, "beyond": beyond},
                )


class MemoryUsageStore:
    """For tests and tools: the same contract, kept in memory."""

    def __init__(self) -> None:
        self.usage: dict[tuple[str, date], list[int]] = defaultdict(lambda: [0, 0])
        self.plans: dict[str, Plan] = {}

    async def plan(self, user_id: str) -> Plan:
        return self.plans.get(user_id) or Plan(get_settings().ai_daily_token_budget)

    async def tokens_on(self, user_id: str, day: date) -> int:
        return self.usage[(user_id, day)][0]

    async def add(self, user_id: str, day: date, tokens: int, requests: int) -> None:
        entry = self.usage[(user_id, day)]
        entry[0] += tokens
        entry[1] += requests


def get_usage_store(
    factory: Annotated[async_sessionmaker[AsyncSession], Depends(get_sessionmaker)],
) -> UsageStore:
    return DatabaseUsageStore(factory)


class RateLimiter:
    """Sliding one-minute window per student."""

    def __init__(self) -> None:
        self.calls: dict[str, deque[float]] = defaultdict(deque)

    def retry_after(self, user_id: str, limit: int, now: float | None = None) -> int:
        """Seconds until the student may call again, or 0 if allowed (and then counts the call)."""
        now = time.monotonic() if now is None else now
        calls = self.calls[user_id]
        while calls and calls[0] <= now - WINDOW_SECONDS:
            calls.popleft()
        if len(calls) >= limit:
            return max(1, int(calls[0] + WINDOW_SECONDS - now) + 1)
        calls.append(now)
        return 0


limiter = RateLimiter()


async def _check(user: CurrentUser, store: UsageStore) -> None:
    """Refuses when the student's AI is paused (403), or they are over the per-minute limit or
    out of credits (429)."""
    settings = get_settings()
    plan = await store.plan(user.id)
    if plan.paused:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="AI is paused on your account. Contact your IntelliPrep admin.",
        )
    wait = limiter.retry_after(user.id, settings.ai_requests_per_minute)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many AI requests in a minute. Try again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )
    if not plan.bonus and await store.tokens_on(user.id, local_today(None)) >= plan.daily:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="You've used today's AI allowance. It resets at midnight (Pakistan time).",
        )


async def ai_quota(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    store: Annotated[UsageStore, Depends(get_usage_store)],
) -> AsyncIterator[None]:
    await _check(user, store)
    async with metered(store, user.id):
        yield


async def ai_quota_streamed(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    store: Annotated[UsageStore, Depends(get_usage_store)],
) -> UsageStore:
    """For streamed answers: checks the limits now; the stream meters itself with `metered`,
    because it keeps running after the endpoint function has returned."""
    await _check(user, store)
    return store


@asynccontextmanager
async def metered(store: UsageStore, user_id: str) -> AsyncIterator[None]:
    """Counts the AI tokens used inside the block toward the student's daily budget."""
    meter: list[int] = []
    token = _meter.set(meter)
    try:
        yield
    finally:
        _meter.reset(token)
        await store.add(user_id, local_today(None), sum(meter), 1)


AIQuota = Depends(ai_quota)
