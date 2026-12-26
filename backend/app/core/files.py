"""Where uploaded files live: a private Supabase Storage bucket, or the database.

With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set, files go to the bucket and their row keeps
only the path; otherwise (local development, tests) the bytes stay in the row's `data` column.
Students never talk to Storage directly: the API checks access with row-level security on the
file's row, then fetches the object with the service key.

Objects whose rows are deleted are queued in `storage_trash` by a trigger and removed by
`empty_trash`, which the scheduler loop calls.
"""

import logging
from urllib.parse import quote

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.db.session import service_session

log = logging.getLogger(__name__)

TRASH_BATCH = 100


class StorageError(Exception):
    """Storage didn't take or return a file; the message is safe to show the student."""


def storage_enabled() -> bool:
    settings = get_settings()
    return bool(settings.supabase_url and settings.supabase_service_role_key)


def _base() -> str:
    return f"{get_settings().supabase_url.rstrip('/')}/storage/v1"


def supabase_admin_headers() -> dict[str, str]:
    """Headers for Supabase's admin APIs (Storage, Auth admin) with the server's key.

    Works with both kinds of key: a legacy service_role key is a JWT and also goes in the
    Authorization header; a new secret key (sb_secret_...) goes only in `apikey`, and Supabase
    turns it into a service-role token itself."""
    key = get_settings().supabase_service_role_key
    if key.startswith("sb_secret_"):
        return {"apikey": key}
    return {"Authorization": f"Bearer {key}", "apikey": key}


_headers = supabase_admin_headers


def _object_url(path: str) -> str:
    return f"{_base()}/object/{get_settings().storage_bucket}/{quote(path)}"


async def _create_bucket(client: httpx.AsyncClient) -> None:
    bucket = get_settings().storage_bucket
    response = await client.post(
        f"{_base()}/bucket",
        headers=_headers(),
        json={"id": bucket, "name": bucket, "public": False},
    )
    if response.status_code not in (200, 201, 409) and "already exists" not in response.text:
        raise StorageError("The file store isn't set up correctly. Try again later.")


async def put_object(path: str, data: bytes, content_type: str) -> None:
    async with httpx.AsyncClient(timeout=60) as client:
        for attempt in range(2):
            response = await client.post(
                _object_url(path),
                headers={**_headers(), "Content-Type": content_type, "x-upsert": "true"},
                content=data,
            )
            if response.is_success:
                return
            # The bucket is created on first use, so a new project needs no manual setup.
            if attempt == 0 and "not found" in response.text.lower():
                await _create_bucket(client)
                continue
            break
    log.error("Storage upload failed: %s %s", response.status_code, response.text[:200])
    raise StorageError("The file couldn't be saved. Try again.")


async def signed_upload_url(path: str) -> str:
    """A one-time address a browser can PUT one file to, without seeing the server's key."""
    url = f"{_base()}/object/upload/sign/{get_settings().storage_bucket}/{quote(path)}"
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(url, headers=_headers(), json={})
        if not response.is_success:
            # The bucket is created on first use, so a new project needs no manual setup.
            await _create_bucket(client)
            response = await client.post(url, headers=_headers(), json={})
    if not response.is_success:
        log.error("Signing an upload failed: %s %s", response.status_code, response.text[:200])
        raise StorageError("The file couldn't be saved. Try again.")
    return _base() + response.json()["url"]


async def get_object(path: str, limit: int | None = None) -> bytes:
    """The object's bytes; with a limit, reading stops after that many."""
    async with httpx.AsyncClient(timeout=60) as client:
        async with client.stream("GET", _object_url(path), headers=_headers()) as response:
            if not response.is_success:
                detail = (await response.aread())[:200]
                log.error("Storage download failed: %s %s", response.status_code, detail)
                raise StorageError("The file couldn't be loaded. Try again.")
            data = bytearray()
            async for chunk in response.aiter_bytes():
                data += chunk
                if limit is not None and len(data) >= limit:
                    return bytes(data[:limit])
    return bytes(data)


async def delete_objects(paths: list[str]) -> None:
    if not paths:
        return
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.request(
            "DELETE",
            f"{_base()}/object/{get_settings().storage_bucket}",
            headers=_headers(),
            json={"prefixes": paths},
        )
    if not response.is_success:
        raise StorageError(f"Storage answered {response.status_code}.")


async def stash(path: str, data: bytes, content_type: str) -> tuple[bytes | None, str | None]:
    """What to save in a file row: (None, path) once the bytes are in Storage, else (data, None)."""
    if not storage_enabled():
        return data, None
    await put_object(path, data, content_type)
    return None, path


async def load(data: bytes | memoryview | None, storage_path: str | None) -> bytes:
    """A file row's bytes, wherever they are."""
    if data is not None:
        return bytes(data)
    if storage_path:
        return await get_object(storage_path)
    raise StorageError("This file is missing.")


async def empty_trash(factory: async_sessionmaker[AsyncSession]) -> int:
    """Removes queued objects from Storage. Returns how many went."""
    if not storage_enabled():
        return 0
    async with service_session(factory) as db:
        paths = list(
            (
                await db.execute(
                    text(
                        "select path from storage_trash order by queued_at limit :n "
                        "for update skip locked"
                    ),
                    {"n": TRASH_BATCH},
                )
            ).scalars()
        )
        if not paths:
            return 0
        await delete_objects(paths)
        await db.execute(
            text("delete from storage_trash where path = any(:paths)"), {"paths": paths}
        )
    return len(paths)
