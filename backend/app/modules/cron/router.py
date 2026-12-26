"""Scheduled jobs for hosts that don't keep the API running, such as Vercel.

There the loops in notifications/scheduler.py and core/maintenance.py can't run, so a timer
(Supabase Cron, see SETUP.md) calls these endpoints with `Authorization: Bearer <CRON_SECRET>`.
Both jobs claim rows with SKIP LOCKED, so overlapping calls are safe.
"""

import hmac
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status

from app.core import maintenance
from app.core.config import get_settings
from app.db.session import get_sessionmaker
from app.modules.notifications import scheduler


def _check_secret(authorization: Annotated[str, Header()] = "") -> None:
    secret = get_settings().cron_secret
    expected = f"Bearer {secret}".encode()
    if not secret or not hmac.compare_digest(authorization.encode(), expected):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not allowed.")


router = APIRouter(
    prefix="/cron", tags=["cron"], dependencies=[Depends(_check_secret)], include_in_schema=False
)


@router.post("/reminders")
async def reminders() -> dict[str, int]:
    return await scheduler.dispatch_due(get_sessionmaker())


@router.post("/maintenance")
async def housekeeping() -> dict[str, int]:
    return await maintenance.run_once(get_sessionmaker())
