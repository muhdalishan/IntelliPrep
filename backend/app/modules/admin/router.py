"""The admin panel: who uses the AI, what it costs, and how much each student may spend.

These handlers read across students, so they use the server's own session. Every one of them
depends on `Admin`, and every change is written to admin_log in the same transaction.
"""

import json
from datetime import date, datetime, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.pricing import to_micros, to_usd
from app.core.security import CurrentUser, get_current_user
from app.core.streaks import local_today
from app.core.usage import Feature, default_daily_micros
from app.db.session import Sessions, service_session
from app.modules.admin.access import Admin, is_admin, is_owner
from app.modules.admin.bans import allow_sign_in, stop_sign_in
from app.modules.auth.router import remove_account

router = APIRouter(prefix="/admin", tags=["admin"])

PAGE = 25
MAX_USD = 100

DailyUsd = Annotated[float, Field(ge=0, le=MAX_USD, allow_inf_nan=False)]


async def write_log(
    db: AsyncSession, admin: CurrentUser, user_id: UUID | None, action: str, **detail: Any
) -> None:
    await db.execute(
        text(
            "insert into public.admin_log (admin_id, user_id, action, detail) "
            "values (:admin, :user, :action, cast(:detail as jsonb))"
        ),
        {"admin": admin.id, "user": user_id, "action": action, "detail": json.dumps(detail)},
    )


async def default_daily(db: AsyncSession) -> int:
    value = await db.execute(text("select daily_micros from public.ai_settings"))
    micros = value.scalar()
    return default_daily_micros() if micros is None else micros


class Access(BaseModel):
    admin: bool


@router.get("/access")
async def read_access(
    user: Annotated[CurrentUser, Depends(get_current_user)], sessions: Sessions
) -> Access:
    """Whether to show the caller the admin panel. The panel's own endpoints check again."""
    return Access(admin=await is_admin(user, sessions))


class DayUse(BaseModel):
    day: date
    cost_usd: float
    requests: int


class FeatureUse(BaseModel):
    feature: Feature
    cost_usd: float
    requests: int
    seconds: int = Field(description="Length of calls and recordings, where the AI gives one")


class Overview(BaseModel):
    students: int
    new_this_week: int
    active_today: int
    paused: int
    blocked: int
    cost_today_usd: float
    cost_month_usd: float
    requests_today: int
    default_daily_usd: float
    days: list[DayUse]
    features: list[FeatureUse]


USE_BY_DAY = (
    "select d.day::date as day, coalesce(sum(u.cost_micros), 0)::bigint as cost, "
    "coalesce(sum(u.requests), 0)::bigint as requests "
    "from generate_series(cast(:start as date), cast(:today as date), interval '1 day') as d(day) "
    "left join public.ai_usage u on u.day = d.day::date "
)


def use_by_day(rows) -> list[DayUse]:
    return [DayUse(day=r["day"], cost_usd=to_usd(r["cost"]), requests=r["requests"]) for r in rows]


async def use_by_feature(db: AsyncSession, user_id: UUID | None) -> list[FeatureUse]:
    """The last 30 days, biggest cost first, for one student or everyone."""
    rows = await db.execute(
        text(
            "select feature, sum(cost_micros)::bigint as cost, sum(requests)::bigint as requests, "
            "sum(seconds)::bigint as seconds from public.ai_usage_detail "
            "where day > cast(:today as date) - 30 "
            "and (cast(:user as uuid) is null or user_id = :user) "
            "group by feature order by cost desc, requests desc, feature"
        ),
        {"user": user_id, "today": local_today(None)},
    )
    return [
        FeatureUse(
            feature=r["feature"],
            cost_usd=to_usd(r["cost"]),
            requests=r["requests"],
            seconds=r["seconds"],
        )
        for r in rows.mappings()
    ]


@router.get("/overview")
async def read_overview(_admin: Admin, sessions: Sessions) -> Overview:
    today = local_today(None)
    async with service_session(sessions) as db:
        totals = (
            (
                await db.execute(
                    text(
                        "select (select count(*) from public.profiles) as students, "
                        "(select count(*) from public.profiles "
                        " where created_at > now() - interval '7 days') as new_this_week, "
                        "(select count(*) from public.ai_usage "
                        " where day = :today and requests > 0) as active_today, "
                        "(select count(*) from public.ai_credits where paused) as paused, "
                        "(select count(*) from public.ai_credits c "
                        " where to_jsonb(c) ->> 'blocked_at' is not null) as blocked, "
                        "(select coalesce(sum(cost_micros), 0)::bigint from public.ai_usage "
                        " where day > cast(:today as date) - 30) as cost_month"
                    ),
                    {"today": today},
                )
            )
            .mappings()
            .one()
        )
        days = use_by_day(
            (
                await db.execute(
                    text(USE_BY_DAY + "group by d.day order by d.day"),
                    {"start": today - timedelta(days=13), "today": today},
                )
            ).mappings()
        )
        features = await use_by_feature(db, None)
        daily = await default_daily(db)
    return Overview(
        students=totals["students"],
        new_this_week=totals["new_this_week"],
        active_today=totals["active_today"],
        paused=totals["paused"],
        blocked=totals["blocked"],
        cost_today_usd=days[-1].cost_usd,
        cost_month_usd=to_usd(totals["cost_month"]),
        requests_today=days[-1].requests,
        default_daily_usd=to_usd(daily),
        days=days,
        features=features,
    )


class Student(BaseModel):
    id: UUID
    name: str
    email: str
    avatar_url: str | None
    joined: datetime
    subjects: int
    used_today_usd: float
    used_week_usd: float
    used_month_usd: float
    live_seconds_month: int
    daily_usd: float
    custom_daily: bool = Field(description="Has their own daily amount, not the default")
    bonus_usd: float
    paused: bool
    last_used: date | None = Field(description="The last day they used the AI")
    blocked_at: datetime | None
    block_reason: str
    admin: bool
    owner: bool = Field(description="Named in ADMIN_EMAILS, so can't be removed here")


class StudentPage(BaseModel):
    total: int
    page: int
    pages: int
    students: list[Student]


STUDENTS = """
select p.id, p.full_name, p.email, p.avatar_url, p.created_at,
  (select count(*) from public.subjects s where s.user_id = p.id) as subjects,
  coalesce(u.today, 0)::bigint as today, coalesce(u.week, 0)::bigint as week,
  coalesce(u.month, 0)::bigint as month, coalesce(l.seconds, 0)::bigint as live_seconds,
  c.daily_micros, coalesce(c.bonus_micros, 0) as bonus_micros, coalesce(c.paused, false) as paused,
  (select max(day) from public.ai_usage d where d.user_id = p.id and d.requests > 0) as last_used,
  cast(to_jsonb(c) ->> 'blocked_at' as timestamptz) as blocked_at,
  coalesce(to_jsonb(c) ->> 'block_reason', '') as block_reason,
  a.user_id is not null as admin
from public.profiles p
left join (
  select user_id, sum(cost_micros) as month,
    sum(cost_micros) filter (where day > cast(:today as date) - 7) as week,
    sum(cost_micros) filter (where day = :today) as today
  from public.ai_usage where day > cast(:today as date) - 30 group by user_id
) u on u.user_id = p.id
left join (
  select user_id, sum(seconds) as seconds from public.ai_usage_detail
  where feature = 'live' and day > cast(:today as date) - 30 group by user_id
) l on l.user_id = p.id
left join public.ai_credits c on c.user_id = p.id
left join public.app_admins a on a.user_id = p.id
"""

ORDER = {
    "usage": "today desc, week desc, p.created_at desc",
    "month": "month desc, today desc, p.created_at desc",
    "name": "lower(p.full_name), p.email",
    "newest": "p.created_at desc",
}


def to_student(row, daily: int) -> Student:
    owner = is_owner(CurrentUser(id=str(row["id"]), email=row["email"], claims={}))
    own = row["daily_micros"]
    return Student(
        id=row["id"],
        name=row["full_name"] or row["email"].split("@")[0],
        email=row["email"],
        avatar_url=row["avatar_url"],
        joined=row["created_at"],
        subjects=row["subjects"],
        used_today_usd=to_usd(row["today"]),
        used_week_usd=to_usd(row["week"]),
        used_month_usd=to_usd(row["month"]),
        live_seconds_month=row["live_seconds"],
        daily_usd=to_usd(daily if own is None else own),
        custom_daily=own is not None,
        bonus_usd=to_usd(row["bonus_micros"]),
        paused=row["paused"],
        last_used=row["last_used"],
        blocked_at=row["blocked_at"],
        block_reason=row["block_reason"],
        admin=row["admin"] or owner,
        owner=owner,
    )


async def one_student(db: AsyncSession, user_id: UUID) -> Student:
    row = (
        (
            await db.execute(
                text(STUDENTS + "where p.id = :id"), {"id": user_id, "today": local_today(None)}
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="This student doesn't exist.")
    return to_student(row, await default_daily(db))


@router.get("/students")
async def list_students(
    _admin: Admin,
    sessions: Sessions,
    search: Annotated[str, Query(max_length=120)] = "",
    show: Literal["all", "paused", "blocked", "custom", "admins"] = "all",
    sort: Literal["usage", "month", "name", "newest"] = "usage",
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
) -> StudentPage:
    # % and _ typed by an admin are looked for as they are.
    term = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    where = "where (p.full_name ilike :term or p.email ilike :term) "
    params: dict[str, Any] = {"term": f"%{term}%", "today": local_today(None)}
    if show == "paused":
        where += "and c.paused "
    elif show == "blocked":
        where += "and to_jsonb(c) ->> 'blocked_at' is not null "
    elif show == "custom":
        where += "and (c.daily_micros is not null or c.bonus_micros > 0) "
    elif show == "admins":
        where += "and (a.user_id is not null or lower(p.email) = any(:owners)) "
        params["owners"] = sorted(get_settings().admin_email_set)
    async with service_session(sessions) as db:
        found = await db.execute(
            text(f"select count(*) from ({STUDENTS} {where}) found"),  # noqa: S608 - fixed text
            params,
        )
        total = found.scalar() or 0
        rows = await db.execute(
            text(f"{STUDENTS} {where} order by {ORDER[sort]}, p.id limit :limit offset :offset"),
            {**params, "limit": PAGE, "offset": (page - 1) * PAGE},
        )
        daily = await default_daily(db)
        students = [to_student(row, daily) for row in rows.mappings()]
    return StudentPage(total=total, page=page, pages=max(1, -(-total // PAGE)), students=students)


class LogEntry(BaseModel):
    id: int
    at: datetime
    admin: str
    student: str | None
    action: str
    detail: dict[str, Any]


async def read_log(db: AsyncSession, user_id: UUID | None, limit: int) -> list[LogEntry]:
    rows = await db.execute(
        text(
            "select l.id, l.created_at, l.action, l.detail, "
            "coalesce(nullif(a.full_name, ''), a.email, 'Deleted account') as admin, "
            "coalesce(nullif(u.full_name, ''), u.email) as student "
            "from public.admin_log l left join public.profiles a on a.id = l.admin_id "
            "left join public.profiles u on u.id = l.user_id "
            "where cast(:user as uuid) is null or l.user_id = :user "
            "order by l.id desc limit :limit"
        ),
        {"user": user_id, "limit": limit},
    )
    return [
        LogEntry(
            id=r["id"],
            at=r["created_at"],
            admin=r["admin"],
            student=r["student"],
            action=r["action"],
            detail=r["detail"],
        )
        for r in rows.mappings()
    ]


@router.get("/log")
async def list_log(_admin: Admin, sessions: Sessions) -> list[LogEntry]:
    async with service_session(sessions) as db:
        return await read_log(db, None, 50)


class StudentDetail(BaseModel):
    student: Student
    days: list[DayUse]
    features: list[FeatureUse]
    log: list[LogEntry]


@router.get("/students/{user_id}")
async def read_student(user_id: UUID, _admin: Admin, sessions: Sessions) -> StudentDetail:
    today = local_today(None)
    async with service_session(sessions) as db:
        student = await one_student(db, user_id)
        days = await db.execute(
            text(USE_BY_DAY + "and u.user_id = :id group by d.day order by d.day"),
            {"id": user_id, "start": today - timedelta(days=13), "today": today},
        )
        return StudentDetail(
            student=student,
            days=use_by_day(days.mappings()),
            features=await use_by_feature(db, user_id),
            log=await read_log(db, user_id, 20),
        )


class StudentPatch(BaseModel):
    daily_usd: DailyUsd | None = None
    use_default: bool = False
    """Back to the default daily amount."""
    paused: bool | None = None


@router.patch("/students/{user_id}")
async def update_student(
    user_id: UUID, body: StudentPatch, admin: Admin, sessions: Sessions
) -> Student:
    async with service_session(sessions) as db:
        before = await one_student(db, user_id)
        await db.execute(
            text(
                "insert into public.ai_credits (user_id) values (:id) "
                "on conflict (user_id) do nothing"
            ),
            {"id": user_id},
        )
        if body.use_default or body.daily_usd is not None:
            after = None if body.use_default else body.daily_usd
            await db.execute(
                text(
                    "update public.ai_credits set daily_micros = :micros, updated_at = now() "
                    "where user_id = :id"
                ),
                {"id": user_id, "micros": None if after is None else to_micros(after)},
            )
            await write_log(
                db,
                admin,
                user_id,
                "daily",
                before_usd=before.daily_usd,
                after_usd=after,
            )
        if body.paused is not None and body.paused != before.paused:
            await db.execute(
                text(
                    "update public.ai_credits set paused = :paused, updated_at = now() "
                    "where user_id = :id"
                ),
                {"id": user_id, "paused": body.paused},
            )
            await write_log(db, admin, user_id, "paused" if body.paused else "resumed")
        return await one_student(db, user_id)


class BonusChange(BaseModel):
    usd: float = Field(
        ge=-MAX_USD, le=MAX_USD, allow_inf_nan=False, description="Below 0 takes it back"
    )


@router.post("/students/{user_id}/bonus")
async def change_bonus(
    user_id: UUID, body: BonusChange, admin: Admin, sessions: Sessions
) -> Student:
    """Extra money, used once the day's amount runs out. It doesn't expire."""
    micros = to_micros(body.usd)
    if micros == 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Enter an amount to add.")
    async with service_session(sessions) as db:
        await one_student(db, user_id)
        await db.execute(
            text(
                "insert into public.ai_credits (user_id, bonus_micros) "
                "values (:id, greatest(0, cast(:micros as bigint))) "
                "on conflict (user_id) do update set updated_at = now(), "
                "bonus_micros = greatest(0, ai_credits.bonus_micros + cast(:micros as bigint))"
            ),
            {"id": user_id, "micros": micros},
        )
        await write_log(db, admin, user_id, "bonus", usd=body.usd)
        return await one_student(db, user_id)


class RoleChange(BaseModel):
    admin: bool


@router.put("/students/{user_id}/role")
async def change_role(user_id: UUID, body: RoleChange, admin: Admin, sessions: Sessions) -> Student:
    async with service_session(sessions) as db:
        student = await one_student(db, user_id)
        if not body.admin and (student.owner or str(user_id) == admin.id):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                detail="This admin is set on the server, so can't be removed here."
                if student.owner
                else "You can't remove yourself. Ask another admin.",
            )
        if body.admin and student.blocked_at:
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Unblock this student first.")
        if body.admin != student.admin:
            if body.admin:
                await db.execute(
                    text(
                        "insert into public.app_admins (user_id, added_by) values (:id, :by) "
                        "on conflict (user_id) do nothing"
                    ),
                    {"id": user_id, "by": admin.id},
                )
            else:
                await db.execute(
                    text("delete from public.app_admins where user_id = :id"), {"id": user_id}
                )
            await write_log(db, admin, user_id, "admin_added" if body.admin else "admin_removed")
        return await one_student(db, user_id)


def refuse_admin(student: Student) -> None:
    if student.admin:
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="This is an admin. Remove them as an admin first."
        )


class BlockChange(BaseModel):
    blocked: bool
    reason: str = Field(default="", max_length=200, description="Shown to the student")


@router.put("/students/{user_id}/block")
async def change_block(
    user_id: UUID, body: BlockChange, admin: Admin, sessions: Sessions
) -> Student:
    """Shuts a student out of everything, or lets them back in. Nothing of theirs is deleted."""
    async with service_session(sessions) as db:
        before = await one_student(db, user_id)
        ready = await db.scalar(
            text(
                "select 1 from pg_attribute where attrelid = 'public.ai_credits'::regclass "
                "and attname = 'blocked_at' and not attisdropped"
            )
        )
    if body.blocked:
        refuse_admin(before)
    if not ready:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Blocking isn't set up yet: run 20270102020000_block_students.sql in Supabase.",
        )
    if not body.blocked:
        await allow_sign_in(user_id)  # first, so nobody is unblocked here but still can't sign in
    reason = body.reason.strip() if body.blocked else ""
    async with service_session(sessions) as db:
        await db.execute(
            text(
                "insert into public.ai_credits (user_id, blocked_at, block_reason) "
                "values (:id, case when :blocked then now() end, :reason) "
                "on conflict (user_id) do update set updated_at = now(), "
                "blocked_at = excluded.blocked_at, block_reason = excluded.block_reason"
            ),
            {"id": user_id, "blocked": body.blocked, "reason": reason},
        )
        if body.blocked:
            await write_log(db, admin, user_id, "blocked", reason=reason)
        elif before.blocked_at:
            await write_log(db, admin, user_id, "unblocked")
        after = await one_student(db, user_id)
    if body.blocked:
        await stop_sign_in(user_id)
    return after


@router.delete("/students/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_student(
    user_id: UUID,
    admin: Admin,
    sessions: Sessions,
    email: Annotated[str, Query(max_length=320, description="Theirs, typed to confirm")],
) -> None:
    """Deletes the account and everything in it, for good."""
    async with service_session(sessions) as db:
        student = await one_student(db, user_id)
    refuse_admin(student)
    if email.strip().lower() != student.email.lower():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="That isn't this student's email."
        )
    await remove_account(str(user_id), sessions)
    async with service_session(sessions) as db:
        await write_log(db, admin, None, "deleted", name=student.name)


class DefaultDaily(BaseModel):
    daily_usd: DailyUsd


@router.put("/settings")
async def change_default(body: DefaultDaily, admin: Admin, sessions: Sessions) -> DefaultDaily:
    """The daily amount for everyone without their own."""
    async with service_session(sessions) as db:
        before = to_usd(await default_daily(db))
        await db.execute(
            text("update public.ai_settings set daily_micros = :micros, updated_at = now()"),
            {"micros": to_micros(body.daily_usd)},
        )
        await write_log(db, admin, None, "default", before_usd=before, after_usd=body.daily_usd)
    return body
