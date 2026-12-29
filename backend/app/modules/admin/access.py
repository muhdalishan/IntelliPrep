"""Who is an admin. Decided here on the server for every request, never by the browser.

The first admins are the addresses in ADMIN_EMAILS; they can make other accounts admins, which
is kept in the app_admins table.
"""

from typing import Annotated

from fastapi import Depends, HTTPException, status
from sqlalchemy import text

from app.core.config import get_settings
from app.core.security import LOCAL_DEV_USER, CurrentUser, get_current_user
from app.db.session import Sessions, service_session


def is_owner(user: CurrentUser) -> bool:
    """An admin named in the server's settings, who can't be removed from the panel."""
    settings = get_settings()
    if settings.local_dev_auth:
        return user.id == LOCAL_DEV_USER.id
    return bool(user.email) and user.email.lower() in settings.admin_email_set


async def is_admin(user: CurrentUser, sessions: Sessions) -> bool:
    if is_owner(user):
        return True
    async with service_session(sessions) as db:
        row = await db.execute(
            text("select 1 from public.app_admins where user_id = :id"), {"id": user.id}
        )
        return row.first() is not None


async def require_admin(
    user: Annotated[CurrentUser, Depends(get_current_user)], sessions: Sessions
) -> CurrentUser:
    if not await is_admin(user, sessions):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admins only.")
    return user


Admin = Annotated[CurrentUser, Depends(require_admin)]
