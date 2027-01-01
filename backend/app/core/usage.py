"""Abuse protection for AI features: a per-minute rate limit and a daily budget in money.

Every AI endpoint depends on `ai_quota`: it refuses the request (429) when the student has made
too many AI requests in the last minute or spent today's budget, and afterwards records what the
request cost. llm.py adds each call's cost to the meter of the request (or background job) it
runs in, so the budget counts what the AI provider actually bills. Amounts are in micro-dollars
(see pricing.py).

The rate limit is kept in memory per API process (Redis replaces it when there are several,
IP-21); the daily budget is stored in the database (ai_usage, split by feature and model in
ai_usage_detail) so it holds across processes and restarts. Admins can give a student their own
daily amount, a bonus for when it runs out, or pause their AI (ai_credits, see modules/admin).
"Today" is the date in Pakistan, so the budget resets at midnight there.
"""

import math
import time
from collections import defaultdict, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Literal, Protocol

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.blocks import BLOCKED, refuse_blocked
from app.core.config import get_settings
from app.core.pricing import to_micros
from app.core.security import CurrentUser, get_current_user
from app.core.streaks import local_today
from app.db.session import get_sessionmaker

WINDOW_SECONDS = 60

Feature = Literal[
    "chat",
    "live",
    "quizzes",
    "flashcards",
    "summaries",
    "exams",
    "notes",
    "documents",
    "voice",
    "other",
]

# The first part of an AI endpoint's address, and the feature its cost is listed under.
FEATURES: dict[str, Feature] = {
    "assistant": "chat",
    "tutor": "chat",
    "live": "live",
    "quiz": "quizzes",
    "flashcards": "flashcards",
    "summary": "summaries",
    "adaptive-exam": "exams",
    "exam-guess": "exams",
    "rag": "notes",
    "documents": "documents",
    "voice": "voice",
}


def feature_of(path: str) -> Feature:
    section = path.removeprefix(get_settings().api_prefix).strip("/").split("/")[0]
    return FEATURES.get(section, "other")


@dataclass
class ModelUse:
    """What one request used of one model."""

    tokens: int = 0
    cost_micros: int = 0
    seconds: float = 0


_meter: ContextVar[dict[str, ModelUse] | None] = ContextVar("ai_usage_meter", default=None)


def record_use(model: str, tokens: int, cost_micros: int, seconds: float = 0) -> None:
    """Called by llm.py after every AI call; counts toward whoever is metering right now."""
    meter = _meter.get()
    if meter is None:
        return
    use = meter.setdefault(model, ModelUse())
    use.tokens += tokens
    use.cost_micros += cost_micros
    use.seconds += seconds


@dataclass(frozen=True)
class Plan:
    """What a student may spend: a daily amount, a bonus after that, and whether AI is paused."""

    daily: int
    bonus: int = 0
    paused: bool = False
    blocked: str | None = None
    """Why an admin blocked the account; None when it isn't blocked."""


@dataclass(frozen=True)
class Allowance:
    """A student's plan next to what they have spent today."""

    plan: Plan
    used: int

    @property
    def remaining(self) -> int:
        return max(0, self.plan.daily - self.used) + self.plan.bonus

    @property
    def left(self) -> float:
        """Share of today's budget left, 0 to 1."""
        total = self.plan.daily + self.plan.bonus
        return 0 if self.plan.paused or not total else min(1, self.remaining / total)


PLAN = text(
    "select coalesce(c.daily_micros, s.daily_micros, cast(:default as bigint)) as daily, "  # noqa: S608
    "coalesce(c.bonus_micros, 0) as bonus, coalesce(c.paused, false) as paused, "
    f"{BLOCKED} as blocked "
    "from (select 1) one left join ai_settings s on true "
    "left join ai_credits c on c.user_id = :uid"
)


def default_daily_micros() -> int:
    return to_micros(get_settings().ai_daily_budget_usd)


class UsageStore(Protocol):
    async def plan(self, user_id: str) -> Plan: ...
    async def spent_on(self, user_id: str, day: date) -> int: ...
    async def charge(
        self,
        user_id: str,
        day: date,
        feature: Feature,
        model: str,
        tokens: int = 0,
        cost_micros: int = 0,
        requests: int = 0,
        seconds: int = 0,
    ) -> None: ...


async def _plan(db: AsyncSession, user_id: str) -> Plan:
    row = await db.execute(PLAN, {"uid": user_id, "default": default_daily_micros()})
    return Plan(**row.mappings().one())


async def add_charge(
    db: AsyncSession,
    user_id: str,
    day: date,
    feature: Feature,
    model: str,
    tokens: int = 0,
    cost_micros: int = 0,
    requests: int = 0,
    seconds: int = 0,
) -> None:
    """Writes a charge in the caller's transaction, so it is saved together with what it is for."""
    used = {
        "uid": user_id,
        "day": day,
        "tokens": tokens,
        "cost": cost_micros,
        "requests": requests,
    }
    total = await db.execute(
        text(
            "insert into ai_usage (user_id, day, tokens, cost_micros, requests) "
            "values (:uid, :day, :tokens, :cost, :requests) "
            "on conflict (user_id, day) do update "
            "set tokens = ai_usage.tokens + excluded.tokens, "
            "cost_micros = ai_usage.cost_micros + excluded.cost_micros, "
            "requests = ai_usage.requests + excluded.requests returning cost_micros"
        ),
        used,
    )
    after = total.scalar_one()
    await db.execute(
        text(
            "insert into ai_usage_detail as d "
            "(user_id, day, feature, model, tokens, cost_micros, requests, seconds) "
            "values (:uid, :day, :feature, :model, :tokens, :cost, :requests, :seconds) "
            "on conflict (user_id, day, feature, model) do update "
            "set tokens = d.tokens + excluded.tokens, "
            "cost_micros = d.cost_micros + excluded.cost_micros, "
            "requests = d.requests + excluded.requests, "
            "seconds = d.seconds + excluded.seconds"
        ),
        {**used, "feature": feature, "model": model, "seconds": seconds},
    )
    # Whatever this spent beyond the day's amount comes out of the bonus.
    daily = (await _plan(db, user_id)).daily
    beyond = max(0, after - daily) - max(0, after - cost_micros - daily)
    if beyond:
        await db.execute(
            text(
                "update ai_credits set bonus_micros = greatest(0, bonus_micros - :beyond) "
                "where user_id = :uid"
            ),
            {"uid": user_id, "beyond": beyond},
        )


class DatabaseUsageStore:
    def __init__(self, factory: async_sessionmaker[AsyncSession]):
        self.factory = factory

    async def spent_on(self, user_id: str, day: date) -> int:
        async with self.factory() as db:
            value = await db.execute(
                text("select cost_micros from ai_usage where user_id = :uid and day = :day"),
                {"uid": user_id, "day": day},
            )
            return value.scalar() or 0

    async def plan(self, user_id: str) -> Plan:
        async with self.factory() as db:
            return await _plan(db, user_id)

    async def charge(
        self,
        user_id: str,
        day: date,
        feature: Feature,
        model: str,
        tokens: int = 0,
        cost_micros: int = 0,
        requests: int = 0,
        seconds: int = 0,
    ) -> None:
        async with self.factory() as db, db.begin():
            await add_charge(
                db, user_id, day, feature, model, tokens, cost_micros, requests, seconds
            )


@dataclass
class Charged:
    """One line of ai_usage_detail, in memory."""

    tokens: int = 0
    cost_micros: int = 0
    requests: int = 0
    seconds: int = 0


class MemoryUsageStore:
    """For tests and tools: keeps what was charged in memory. A bonus isn't spent."""

    def __init__(self) -> None:
        self.lines: dict[tuple[str, date, Feature, str], Charged] = defaultdict(Charged)
        self.plans: dict[str, Plan] = {}

    async def plan(self, user_id: str) -> Plan:
        return self.plans.get(user_id) or Plan(default_daily_micros())

    async def spent_on(self, user_id: str, day: date) -> int:
        return sum(
            line.cost_micros for key, line in self.lines.items() if key[:2] == (user_id, day)
        )

    async def charge(
        self,
        user_id: str,
        day: date,
        feature: Feature,
        model: str,
        tokens: int = 0,
        cost_micros: int = 0,
        requests: int = 0,
        seconds: int = 0,
    ) -> None:
        line = self.lines[(user_id, day, feature, model)]
        line.tokens += tokens
        line.cost_micros += cost_micros
        line.requests += requests
        line.seconds += seconds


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


async def read_allowance(store: UsageStore, user_id: str) -> Allowance:
    plan = await store.plan(user_id)
    refuse_blocked(plan.blocked)
    return Allowance(plan, await store.spent_on(user_id, local_today(None)))


async def check_quota(store: UsageStore, user_id: str) -> None:
    """Refuses when the student's AI is paused (403), or they are over the per-minute limit or
    out of budget (429)."""
    plan = await store.plan(user_id)
    refuse_blocked(plan.blocked)
    if plan.paused:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="AI is paused on your account. Contact your IntelliPrep admin.",
        )
    wait = limiter.retry_after(user_id, get_settings().ai_requests_per_minute)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many AI requests in a minute. Try again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )
    if not Allowance(plan, await store.spent_on(user_id, local_today(None))).remaining:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="You've used today's AI allowance. It resets at midnight (Pakistan time).",
        )


async def ai_quota(
    request: Request,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    store: Annotated[UsageStore, Depends(get_usage_store)],
) -> AsyncIterator[None]:
    await check_quota(store, user.id)
    async with metered(store, user.id, feature_of(request.url.path)):
        yield


async def ai_quota_streamed(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    store: Annotated[UsageStore, Depends(get_usage_store)],
) -> UsageStore:
    """For streamed answers: checks the limits now; the stream meters itself with `metered`,
    because it keeps running after the endpoint function has returned."""
    await check_quota(store, user.id)
    return store


@asynccontextmanager
async def metered(store: UsageStore, user_id: str, feature: Feature) -> AsyncIterator[None]:
    """Counts what the AI calls inside the block cost toward the student's daily budget."""
    meter: dict[str, ModelUse] = {}
    token = _meter.set(meter)
    try:
        yield
    finally:
        _meter.reset(token)
        # One request, even when it used several models: it is counted on the costliest. A
        # request that never reached the AI still counts, under the model "none".
        used = sorted(meter.items(), key=lambda item: item[1].cost_micros, reverse=True)
        for position, (model, use) in enumerate(used or [("none", ModelUse())]):
            await store.charge(
                user_id,
                local_today(None),
                feature,
                model,
                tokens=use.tokens,
                cost_micros=use.cost_micros,
                requests=0 if position else 1,
                seconds=math.ceil(use.seconds),
            )


AIQuota = Depends(ai_quota)
