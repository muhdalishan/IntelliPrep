"""The admin panel: who uses the AI, how much, and how many credits each student gets.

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
from app.core.security import CurrentUser, get_current_user
from app.core.streaks import local_today
from app.core.usage import TOKENS_PER_CREDIT
from app.db.session import Sessions, service_session
from app.modules.admin.access import Admin, is_admin, is_owner

router = APIRouter(prefix="/admin", tags=["admin"])

PAGE = 25
MAX_CREDITS = 100_000


def credits(tokens: int | None) -> int:
    """Tokens as whole credits, rounded up so any use shows."""
    return -(-(tokens or 0) // TOKENS_PER_CREDIT)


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
    value = await db.execute(text("select daily_tokens from public.ai_settings"))
    tokens = value.scalar()
    return get_settings().ai_daily_token_budget if tokens is None else tokens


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
    credits: int
    requests: int


class Overview(BaseModel):
    students: int
    new_this_week: int
    active_today: int
    credits_today: int
    requests_today: int
    paused: int
    default_daily_credits: int
    days: list[DayUse]


USE_BY_DAY = (
    "select d.day::date as day, coalesce(sum(u.tokens), 0)::bigint as tokens, "
    "coalesce(sum(u.requests), 0)::bigint as requests "
    "from generate_series(cast(:start as date), cast(:today as date), interval '1 day') as d(day) "
    "left join public.ai_usage u on u.day = d.day::date "
)


def use_by_day(rows) -> list[DayUse]:
    return [
        DayUse(day=r["day"], credits=credits(r["tokens"]), requests=r["requests"]) for r in rows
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
                        "(select count(*) from public.ai_credits where paused) as paused"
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
        daily = await default_daily(db)
    return Overview(
        **totals,
        credits_today=days[-1].credits,
        requests_today=days[-1].requests,
        default_daily_credits=credits(daily),
        days=days,
    )


class Student(BaseModel):
    id: UUID
    name: str
    email: str
    avatar_url: str | None
    joined: datetime
    subjects: int
    used_today: int
    used_week: int
    daily_credits: int
    custom_daily: bool = Field(description="Has their own daily amount, not the default")
    bonus_credits: int
    paused: bool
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
  c.daily_tokens, coalesce(c.bonus_tokens, 0) as bonus_tokens, coalesce(c.paused, false) as paused,
  a.user_id is not null as admin
from public.profiles p
left join (
  select user_id, sum(tokens) as week, sum(tokens) filter (where day = :today) as today
  from public.ai_usage where day > cast(:today as date) - 7 group by user_id
) u on u.user_id = p.id
left join public.ai_credits c on c.user_id = p.id
left join public.app_admins a on a.user_id = p.id
"""

ORDER = {
    "usage": "today desc, week desc, p.created_at desc",
    "name": "lower(p.full_name), p.email",
    "newest": "p.created_at desc",
}


def to_student(row, daily: int) -> Student:
    owner = is_owner(CurrentUser(id=str(row["id"]), email=row["email"], claims={}))
    own = row["daily_tokens"]
    return Student(
        id=row["id"],
        name=row["full_name"] or row["email"].split("@")[0],
        email=row["email"],
        avatar_url=row["avatar_url"],
        joined=row["created_at"],
        subjects=row["subjects"],
        used_today=credits(row["today"]),
        used_week=credits(row["week"]),
        daily_credits=credits(daily if own is None else own),
        custom_daily=own is not None,
        bonus_credits=credits(row["bonus_tokens"]),
        paused=row["paused"],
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
    show: Literal["all", "paused", "custom", "admins"] = "all",
    sort: Literal["usage", "name", "newest"] = "usage",
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
) -> StudentPage:
    # % and _ typed by an admin are looked for as they are.
    term = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    where = "where (p.full_name ilike :term or p.email ilike :term) "
    params: dict[str, Any] = {"term": f"%{term}%", "today": local_today(None)}
    if show == "paused":
        where += "and c.paused "
    elif show == "custom":
        where += "and (c.daily_tokens is not null or c.bonus_tokens > 0) "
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
            log=await read_log(db, user_id, 20),
        )


class StudentPatch(BaseModel):
    daily_credits: int | None = Field(default=None, ge=0, le=MAX_CREDITS)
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
        if body.use_default or body.daily_credits is not None:
            tokens = None if body.use_default else body.daily_credits * TOKENS_PER_CREDIT
            await db.execute(
                text(
                    "update public.ai_credits set daily_tokens = :tokens, updated_at = now() "
                    "where user_id = :id"
                ),
                {"id": user_id, "tokens": tokens},
            )
            await write_log(
                db,
                admin,
                user_id,
                "daily",
                before=before.daily_credits,
                after=None if body.use_default else body.daily_credits,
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
    credits: int = Field(ge=-MAX_CREDITS, le=MAX_CREDITS, description="Below 0 takes them back")


@router.post("/students/{user_id}/bonus")
async def change_bonus(
    user_id: UUID, body: BonusChange, admin: Admin, sessions: Sessions
) -> Student:
    """Extra credits, used once the day's amount runs out. They don't expire."""
    if body.credits == 0:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Enter how many credits to add."
        )
    async with service_session(sessions) as db:
        await one_student(db, user_id)
        await db.execute(
            text(
                "insert into public.ai_credits (user_id, bonus_tokens) "
                "values (:id, greatest(0, cast(:tokens as bigint))) "
                "on conflict (user_id) do update set updated_at = now(), "
                "bonus_tokens = greatest(0, ai_credits.bonus_tokens + cast(:tokens as bigint))"
            ),
            {"id": user_id, "tokens": body.credits * TOKENS_PER_CREDIT},
        )
        await write_log(db, admin, user_id, "bonus", credits=body.credits)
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


class DefaultDaily(BaseModel):
    daily_credits: int = Field(ge=0, le=MAX_CREDITS)


@router.put("/settings")
async def change_default(body: DefaultDaily, admin: Admin, sessions: Sessions) -> DefaultDaily:
    """The daily amount for everyone without their own."""
    async with service_session(sessions) as db:
        before = credits(await default_daily(db))
        await db.execute(
            text("update public.ai_settings set daily_tokens = :tokens, updated_at = now()"),
            {"tokens": body.daily_credits * TOKENS_PER_CREDIT},
        )
        await write_log(db, admin, None, "default", before=before, after=body.daily_credits)
    return body
