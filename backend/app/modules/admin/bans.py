"""Stops a blocked student signing in at Supabase.

Our own API refuses a blocked student at once, whatever happens here. This also ends their
session with Supabase itself: no new sign-in, and no new token once the current one runs out.
"""

import logging
from uuid import UUID

import httpx
from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.files import supabase_admin_headers

log = logging.getLogger(__name__)

FOR_GOOD = "876000h"  # 100 years: Supabase has no "forever"


async def _set_ban(user_id: UUID, duration: str) -> bool:
    settings = get_settings()
    if settings.local_dev_auth or not settings.supabase_service_role_key:
        return True  # nothing to tell
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.put(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}",
                headers=supabase_admin_headers(),
                json={"ban_duration": duration},
            )
    except httpx.HTTPError:
        return False
    return response.is_success


async def stop_sign_in(user_id: UUID) -> None:
    if not await _set_ban(user_id, FOR_GOOD):
        log.warning("Supabase didn't stop a blocked student's sign-in; the API still refuses them")


async def allow_sign_in(user_id: UUID) -> None:
    if not await _set_ban(user_id, "none"):
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            detail="Couldn't unblock them at the sign-in service. Try again in a minute.",
        )
