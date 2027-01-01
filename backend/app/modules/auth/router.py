"""Authentication and profiles.

Sign-up, login and token refresh happen in the browser with Supabase Auth; this
module verifies tokens, serves the caller's profile and deletes accounts.
"""

from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.core.config import get_settings
from app.core.files import supabase_admin_headers
from app.core.pricing import to_usd
from app.core.security import DEV_USERS, CurrentUser, get_current_user
from app.core.usage import UsageStore, get_usage_store, read_allowance
from app.db.session import Sessions, UserDb, service_session, user_session

router = APIRouter(prefix="/auth", tags=["auth"])


class Profile(BaseModel):
    id: UUID
    email: str
    full_name: str
    notification_channel: str
    avatar_url: str | None
    study_goal_days: int = 5


@router.get("/me")
async def read_me(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    db: UserDb,
) -> Profile:
    # RLS limits profiles to the caller's own row, so no WHERE on the id is needed for safety;
    # it is kept to make the intent explicit.
    result = await db.execute(
        text(
            "select id, email, full_name, notification_channel, avatar_url, study_goal_days "
            "from public.profiles where id = (select auth.uid())"
        )
    )
    row = result.mappings().first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")
    return Profile.model_validate(dict(row))


class Allowance(BaseModel):
    used_usd: float
    budget_usd: float
    bonus_usd: float = Field(description="Extra money for when today's amount runs out")
    left: float = Field(description="Share of today's AI allowance still left, 0 to 1")
    paused: bool


@router.get("/ai-allowance")
async def read_ai_allowance(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    store: Annotated[UsageStore, Depends(get_usage_store)],
) -> Allowance:
    """How much of today's AI allowance the caller has used (resets at midnight, Pakistan)."""
    allowance = await read_allowance(store, user.id)
    return Allowance(
        used_usd=to_usd(allowance.used),
        budget_usd=to_usd(allowance.plan.daily),
        bonus_usd=to_usd(allowance.plan.bonus),
        left=allowance.left,
        paused=allowance.plan.paused,
    )


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    user: Annotated[CurrentUser, Depends(get_current_user)], sessions: Sessions
) -> None:
    """Deletes the caller's account and everything in it."""
    async with user_session(sessions, user):
        pass  # refuses a blocked student, who could otherwise delete the account and join again
    await remove_account(user.id, sessions)


async def remove_account(user_id: str, sessions: Sessions) -> None:
    """Deletes an account and, through the foreign keys, everything in it.

    The Supabase Auth user is removed with the admin API (service role key); its profile and all
    rows that belong to it go with it, and their stored files are queued for removal.
    """
    settings = get_settings()
    if settings.local_dev_auth:
        async with service_session(sessions) as db:
            await db.execute(text("delete from auth.users where id = :id"), {"id": user_id})
        return
    if not settings.supabase_service_role_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Account deletion isn't set up on this server yet.",
        )
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.delete(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}",
            headers=supabase_admin_headers(),
        )
    if response.status_code not in (200, 204, 404):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The account couldn't be deleted right now. Try again in a minute.",
        )


class DevStudent(BaseModel):
    key: str
    name: str


class DevSession(BaseModel):
    current: DevStudent
    students: list[DevStudent]


@router.get("/dev-session")
def dev_session(x_dev_user: Annotated[str | None, Header()] = None) -> DevSession:
    """Which test student this browser is acting as. Only exists in local development."""
    if not get_settings().local_dev_auth:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    students = [DevStudent(key=key, name=name) for key, (_id, name) in DEV_USERS.items()]
    current = next((s for s in students if s.key == (x_dev_user or "").lower()), students[0])
    return DevSession(current=current, students=students)


AVATAR = r"^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$"


class ProfilePatch(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=200_000, pattern=AVATAR)
    """A small photo as a data: URL."""
    remove_avatar: bool = False
    study_goal_days: int | None = Field(default=None, ge=1, le=7)


@router.patch("/me")
async def update_me(body: ProfilePatch, db: UserDb) -> Profile:
    """Changes the caller's name (shown to classmates in study groups), photo or weekly goal."""
    changes = body.model_dump(exclude_none=True, exclude={"remove_avatar"})
    if "full_name" in changes:
        changes["full_name"] = changes["full_name"].strip()
    if body.remove_avatar:
        changes["avatar_url"] = None
    if not changes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Nothing to change."
        )
    assignments = ", ".join(f"{column} = :{column}" for column in changes)  # columns from the model
    row = (
        (
            await db.execute(
                text(
                    f"update public.profiles set {assignments} where id = (select auth.uid()) "  # noqa: S608
                    "returning id, email, full_name, notification_channel, avatar_url, "
                    "study_goal_days"
                ),
                changes,
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")
    return Profile.model_validate(dict(row))
