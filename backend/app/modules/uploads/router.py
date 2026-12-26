"""Large uploads on hosts that limit request size (Vercel: 4.5 MB).

The browser asks for a one-time address, sends the file straight to private Storage, then calls
the usual endpoint with a tiny stand-in file holding a reference to it. Endpoints read uploads
with `read_upload`, which accepts either a real file or a stand-in.
"""

import logging
import re
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from app.core import files
from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user

log = logging.getLogger(__name__)

router = APIRouter(prefix="/uploads", tags=["uploads"])

MAX_BYTES = 25 * 1024 * 1024
MARKER = b"intelliprep-stored-upload:"
_ID = re.compile(r"[0-9a-f]{32}")


class UploadIn(BaseModel):
    size: int = Field(gt=0)


class UploadTarget(BaseModel):
    """Both are null when this server takes files of any allowed size directly."""

    url: str | None = None
    reference: str | None = None


def _path(user: CurrentUser, upload_id: str) -> str:
    return f"uploads/{user.id}/{upload_id}"


@router.post("")
async def start_upload(
    body: UploadIn, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> UploadTarget:
    if not (get_settings().vercel and files.storage_enabled()):
        return UploadTarget()
    if body.size > MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail="This file is over 25 MB."
        )
    upload_id = uuid4().hex
    url = await files.signed_upload_url(_path(user, upload_id))
    return UploadTarget(url=url, reference=MARKER.decode() + upload_id)


async def read_upload(file: UploadFile, user: CurrentUser, limit: int) -> bytes:
    """The uploaded bytes, at most limit + 1 of them so the caller can tell it's too big."""
    data = await file.read(limit + 1)
    if not (data.startswith(MARKER) and files.storage_enabled()):
        return data
    upload_id = data[len(MARKER) :].decode("ascii", "replace")
    if not _ID.fullmatch(upload_id):
        return data
    # The path is built from the caller's own id, so nobody can name someone else's upload.
    path = _path(user, upload_id)
    data = await files.get_object(path, limit + 1)
    try:
        await files.delete_objects([path])
    except Exception:  # the student's upload still counts if tidying up fails
        log.warning("Couldn't remove temporary upload", exc_info=True)
    return data
