"""Live calls in the database: who is on one, what it has cost, and when it has to stop.

The browser reports what each answer used, and could lie or go quiet. So a call is never charged
less than FLOOR_MICROS_PER_SECOND for the time it was connected, each answer is billed once, and
calls that stop reporting are hung up by the maintenance job.

Every change goes through `settle`, which locks the call's row: reports arriving at the same
moment are worked through one after the other. What they add is charged in the same transaction,
so a call and the student's spending can never disagree.
"""

import logging
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.pricing import realtime_cost_micros, total_tokens
from app.core.streaks import local_today
from app.core.usage import add_charge
from app.db.session import service_session
from app.modules.live import calls

log = logging.getLogger(__name__)

Factory = async_sessionmaker[AsyncSession]

MAX_SECONDS = 600
SILENT_SECONDS = 60  # the browser reports every 20 seconds
FLOOR_MICROS_PER_SECOND = 100  # $0.006 a minute
# OpenAI ends every call after an hour, so older ones no longer need hanging up.
HANG_UP_WITHIN_HOURS = 2


@dataclass(frozen=True)
class Report:
    """What one answer used, as the browser passed it on."""

    response_id: str
    usage: dict


@dataclass(frozen=True)
class State:
    user_id: str
    call_id: str | None
    subject_id: UUID | None
    ended: bool
    seconds: int
    cost_micros: int


LOCKED = text(
    "select user_id, call_id, subject_id, model, cost_micros, reported_micros, "
    "ended_at is not null as ended, "
    "coalesce(cast(:response as text) = any(seen_responses), false) as billed, "
    "cast(floor(extract(epoch from last_seen_at - started_at)) as int) as counted, "
    "cast(floor(extract(epoch from "
    "  coalesce(ended_at, greatest(now(), last_seen_at)) - started_at)) as int) as elapsed "
    "from live_sessions where id = :id and (cast(:uid as uuid) is null or user_id = :uid) "
    "for update"
)

SETTLED = text(
    "update live_sessions set tokens = tokens + :tokens, cost_micros = cost_micros + :cost, "
    "reported_micros = :reported, "
    "seen_responses = seen_responses || cast(:seen as text[]), "
    "last_seen_at = case when ended_at is null then greatest(now(), last_seen_at) "
    "  else last_seen_at end, "
    "ended_at = case when :close then coalesce(ended_at, greatest(now(), last_seen_at)) "
    "  else ended_at end "
    "where id = :id"
)


async def settle(
    factory: Factory,
    session_id: UUID,
    user_id: str | None = None,
    *,
    report: Report | None = None,
    close: bool = False,
) -> State | None:
    """Bills an answer and the time since the last report, and closes the call if asked.

    With a `user_id`, only that student's call is found. Safe to repeat.
    """
    async with service_session(factory) as db:
        found = await db.execute(
            LOCKED,
            {"id": session_id, "uid": user_id, "response": report and report.response_id},
        )
        row = found.mappings().one_or_none()
        if row is None:
            return None
        seconds = min(row["elapsed"], MAX_SECONDS)
        tokens, reported = 0, row["reported_micros"]
        new = report if report and not row["billed"] else None
        if new:
            tokens = total_tokens(new.usage)
            reported += realtime_cost_micros(row["model"], new.usage)
        connected = row["call_id"] and not row["ended"]
        floor = seconds * FLOOR_MICROS_PER_SECOND if connected else 0
        # The answers or the time, whichever costs more: time already paid for counts toward both.
        cost = max(0, max(reported, floor) - row["cost_micros"])
        await db.execute(
            SETTLED,
            {
                "id": session_id,
                "tokens": tokens,
                "cost": cost,
                "reported": reported,
                "seen": [new.response_id] if new else [],
                "close": close,
            },
        )
        more_seconds = seconds - min(row["counted"], MAX_SECONDS)
        if new or cost or more_seconds:
            await add_charge(
                db,
                str(row["user_id"]),
                local_today(None),
                "live",
                row["model"],
                tokens=tokens,
                cost_micros=cost,
                requests=1 if new else 0,
                seconds=more_seconds,
            )
    return State(
        user_id=str(row["user_id"]),
        call_id=row["call_id"],
        subject_id=row["subject_id"],
        ended=row["ended"] or close,
        seconds=seconds,
        cost_micros=row["cost_micros"] + cost,
    )


async def hang_up(factory: Factory, session_id: UUID, call_id: str) -> None:
    """A call's id is forgotten once it's over, so an id left on an ended call means try again."""
    if await calls.hang_up(call_id):
        async with service_session(factory) as db:
            await db.execute(
                text("update live_sessions set call_id = null where id = :id"), {"id": session_id}
            )


async def end(factory: Factory, session_id: UUID, user_id: str | None = None) -> State | None:
    state = await settle(factory, session_id, user_id, close=True)
    if state and state.call_id:
        await hang_up(factory, session_id, state.call_id)
    return state


async def open_session(factory: Factory, user_id: str, model: str, subject_id: UUID | None) -> UUID:
    """A row for a call about to start, ending any call the student is already on."""
    async with service_session(factory) as db:
        # Two calls started at the same moment take turns, so the later one ends the earlier.
        await db.execute(
            text("select pg_advisory_xact_lock(hashtextextended('live:' || :uid, 0))"),
            {"uid": user_id},
        )
        earlier = await db.scalars(
            text("select id from live_sessions where user_id = :uid and ended_at is null"),
            {"uid": user_id},
        )
        others = list(earlier)
        opened = await db.execute(
            text(
                "insert into live_sessions (user_id, model, subject_id) "
                "values (:uid, :model, :subject) returning id"
            ),
            {"uid": user_id, "model": model, "subject": subject_id},
        )
        session_id = opened.scalar_one()
    for other in others:
        await end(factory, other)
    return session_id


async def connect(factory: Factory, session_id: UUID, call_id: str) -> bool:
    """Starts the clock. False when a newer call ended this one while it was connecting. Its id is
    kept even so, until `hang_up` succeeds."""
    async with service_session(factory) as db:
        connected = await db.execute(
            text(
                "update live_sessions "
                "set call_id = :call, "
                "started_at = case when ended_at is null then now() else started_at end, "
                "last_seen_at = case when ended_at is null then now() else last_seen_at end "
                "where id = :id returning ended_at is null"
            ),
            {"id": session_id, "call": call_id},
        )
        return bool(connected.scalar())


async def discard(factory: Factory, session_id: UUID) -> None:
    """Forgets a call that never started."""
    async with service_session(factory) as db:
        await db.execute(text("delete from live_sessions where id = :id"), {"id": session_id})


async def close_stale(factory: Factory) -> int:
    """Ends calls that went quiet or ran too long, and retries hang-ups that failed."""
    async with service_session(factory) as db:
        stale = list(
            await db.scalars(
                text(
                    "select id from live_sessions where ended_at is null and "
                    "(last_seen_at < now() - make_interval(secs => :silent) "
                    "or started_at < now() - make_interval(secs => :longest))"
                ),
                {"silent": SILENT_SECONDS, "longest": MAX_SECONDS},
            )
        )
        still_up = await db.execute(
            text(
                "select id, call_id from live_sessions "
                "where ended_at is not null and call_id is not null "
                "and started_at > now() - make_interval(hours => :hours)"
            ),
            {"hours": HANG_UP_WITHIN_HOURS},
        )
        unfinished = still_up.all()
    for session_id in stale:
        await end(factory, session_id)
    for session_id, call_id in unfinished:
        await hang_up(factory, session_id, call_id)
    return len(stale)
