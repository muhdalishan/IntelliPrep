"""Study groups: create or join with an invite code, share subjects, chat with files.

Access rules live in the database (migration 20261103000000_study_groups.sql); these endpoints
run as the calling student, so a request can never see or change more than the policies allow.
"""

import asyncio
import json
import logging
import re
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import event as sa_event
from sqlalchemy import text

from app.core import background as background_work
from app.core import files as file_store
from app.core import llm
from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user
from app.core.usage import (
    DatabaseUsageStore,
    UsageStore,
    check_quota,
    get_usage_store,
    metered,
    read_allowance,
)
from app.db.errors import db_errors
from app.db.session import Sessions, UserDb, get_sessionmaker, service_session, user_session
from app.modules.documents.router import add_document
from app.modules.groups.live import hub
from app.modules.uploads.router import read_upload

log = logging.getLogger(__name__)

router = APIRouter(prefix="/groups", tags=["groups"])


async def _stash(group_id: UUID, name: str, kind: str, data: bytes) -> dict[str, Any]:
    """The `data` and `path` columns for a new attachment (Storage when it's set up)."""
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", name)[-120:] or "file"
    stored, path = await file_store.stash(f"groups/{group_id}/{uuid4()}/{safe}", data, kind)
    return {"data": stored, "path": path}


class GroupSummary(BaseModel):
    id: UUID
    name: str
    invite_code: str
    role: str
    member_count: int
    subject_count: int


class Member(BaseModel):
    user_id: UUID
    full_name: str
    avatar_url: str | None
    role: str
    joined_at: datetime


class SharedSubject(BaseModel):
    id: UUID
    name: str
    exam_date: str | None
    shared_by: UUID
    shared_by_name: str


class GroupDetail(BaseModel):
    id: UUID
    name: str
    invite_code: str
    role: str
    members: list[Member]
    subjects: list[SharedSubject]


class Attachment(BaseModel):
    id: UUID
    filename: str
    content_type: str
    size_bytes: int
    transcript: str | None = None
    transcript_status: Literal["pending", "done", "failed"] | None = None
    """For voice notes: written out in the background after posting."""


class ReplyRef(BaseModel):
    id: int
    author: str
    excerpt: str


class Reaction(BaseModel):
    emoji: str
    user_ids: list[UUID]


class Message(BaseModel):
    id: int
    user_id: UUID
    author: str
    body: str
    created_at: datetime
    attachments: list[Attachment] = Field(default_factory=list)
    resource: dict[str, Any] | None = None
    """A snapshot of a quiz, deck, summary or document shared from a subject."""
    reply_to: ReplyRef | None = None
    reactions: list[Reaction] = Field(default_factory=list)


class CreateGroup(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class JoinGroup(BaseModel):
    invite_code: str = Field(min_length=4, max_length=16)


class ShareSubject(BaseModel):
    subject_id: UUID


class PostMessage(BaseModel):
    body: str = Field(min_length=1, max_length=2_000)
    reply_to: int | None = None


class React(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


async def _detail(db: UserDb, group_id: UUID) -> GroupDetail:
    group = (
        (
            await db.execute(
                text(
                    "select g.id, g.name, g.invite_code, m.role from study_groups g "
                    "join group_members m on m.group_id = g.id and m.user_id = (select auth.uid()) "
                    "where g.id = :gid"
                ),
                {"gid": group_id},
            )
        )
        .mappings()
        .first()
    )
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found.")
    members = [
        Member(**row)
        for row in (
            await db.execute(text("select * from group_member_list(:gid)"), {"gid": group_id})
        ).mappings()
    ]
    names = {m.user_id: m.full_name for m in members}
    subjects = [
        SharedSubject(
            id=row["id"],
            name=row["name"],
            exam_date=row["exam_date"].isoformat() if row["exam_date"] else None,
            shared_by=row["shared_by"],
            shared_by_name=names.get(row["shared_by"], "A former member"),
        )
        for row in (
            await db.execute(
                text(
                    "select s.id, s.name, s.exam_date, gs.shared_by from group_subjects gs "
                    "join subjects s on s.id = gs.subject_id where gs.group_id = :gid "
                    "order by gs.shared_at"
                ),
                {"gid": group_id},
            )
        ).mappings()
    ]
    return GroupDetail(**group, members=members, subjects=subjects)


@router.get("")
async def list_groups(db: UserDb) -> list[GroupSummary]:
    rows = await db.execute(
        text(
            "select g.id, g.name, g.invite_code, m.role, "
            "(select count(*) from group_members x where x.group_id = g.id) as member_count, "
            "(select count(*) from group_subjects s where s.group_id = g.id) as subject_count "
            "from study_groups g "
            "join group_members m on m.group_id = g.id and m.user_id = (select auth.uid()) "
            "order by g.created_at"
        )
    )
    return [GroupSummary(**row) for row in rows.mappings()]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_group(body: CreateGroup, db: UserDb) -> GroupDetail:
    with db_errors():
        group_id = (
            await db.execute(
                text("insert into study_groups (name) values (:name) returning id"),
                {"name": body.name.strip()},
            )
        ).scalar_one()
    return await _detail(db, group_id)


@router.post("/join")
async def join_group(body: JoinGroup, db: UserDb) -> GroupDetail:
    with db_errors():
        group_id = (
            await db.execute(text("select join_group(:code)"), {"code": body.invite_code})
        ).scalar_one()
    return await _detail(db, group_id)


@router.get("/{group_id}")
async def get_group(group_id: UUID, db: UserDb) -> GroupDetail:
    return await _detail(db, group_id)


@router.post("/{group_id}/subjects", status_code=status.HTTP_201_CREATED)
async def share_subject(group_id: UUID, body: ShareSubject, db: UserDb) -> GroupDetail:
    with db_errors():
        await db.execute(
            text("insert into group_subjects (group_id, subject_id) values (:gid, :sid)"),
            {"gid": group_id, "sid": body.subject_id},
        )
    return await _detail(db, group_id)


@router.delete("/{group_id}/subjects/{subject_id}")
async def unshare_subject(group_id: UUID, subject_id: UUID, db: UserDb) -> GroupDetail:
    removed = (
        await db.execute(
            text(
                "delete from group_subjects where group_id = :gid and subject_id = :sid returning 1"
            ),
            {"gid": group_id, "sid": subject_id},
        )
    ).first()
    if removed is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the student who shared it, or the group lead, can unshare a subject.",
        )
    return await _detail(db, group_id)


@router.post("/{group_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
async def leave_group(group_id: UUID, db: UserDb) -> None:
    await db.execute(text("select leave_group(:gid)"), {"gid": group_id})


@router.delete("/{group_id}/members/{user_id}")
async def remove_member(group_id: UUID, user_id: UUID, db: UserDb) -> GroupDetail:
    caller_role = (
        await db.execute(
            text(
                "select role from group_members "
                "where group_id = :gid and user_id = (select auth.uid())"
            ),
            {"gid": group_id},
        )
    ).scalar_one_or_none()
    if caller_role is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found.")
    if caller_role != "lead":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Only the group lead can remove members."
        )
    removed = (
        await db.execute(
            text("delete from group_members where group_id = :gid and user_id = :uid returning 1"),
            {"gid": group_id, "uid": user_id},
        )
    ).first()
    if removed is None:
        exists = (
            await db.execute(
                text("select 1 from group_members where group_id = :gid and user_id = :uid"),
                {"gid": group_id, "uid": user_id},
            )
        ).first()
        if exists is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found.")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Use Leave group to remove yourself."
        )
    return await _detail(db, group_id)


@router.get("/{group_id}/messages")
async def list_messages(
    group_id: UUID, db: UserDb, after: int = Query(default=0, ge=0)
) -> list[Message]:
    member = (
        await db.execute(
            text(
                "select 1 from group_members "
                "where group_id = :gid and user_id = (select auth.uid())"
            ),
            {"gid": group_id},
        )
    ).first()
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found.")
    rows = await db.execute(
        text(
            "select m.id, m.user_id, coalesce(l.full_name, 'A former member') as author, "
            "m.body, m.created_at, m.resource, m.reply_to as reply_id from group_messages m "
            "left join group_member_list(:gid) l on l.user_id = m.user_id "
            "where m.group_id = :gid and m.id > :after order by m.id desc limit 100"
        ),
        {"gid": group_id, "after": after},
    )
    return await _hydrate(db, group_id, list(reversed(rows.mappings().all())))


async def _hydrate(db: UserDb, group_id: UUID, rows: list[Any]) -> list[Message]:
    """Messages from rows, with their files, the message each replies to, and reactions."""
    reply_ids = {row["reply_id"] for row in rows if row.get("reply_id")}
    messages = [Message(**{k: v for k, v in row.items() if k != "reply_id"}) for row in rows]
    if reply_ids:
        refs = await db.execute(
            text(
                "select m.id, coalesce(l.full_name, 'A former member') as author, m.body, "
                "m.resource ->> 'title' as title, "
                "(select count(*) from group_attachments a where a.message_id = m.id) as files "
                "from group_messages m left join group_member_list(:gid) l "
                "on l.user_id = m.user_id where m.group_id = :gid and m.id = any(:ids)"
            ),
            {"gid": group_id, "ids": list(reply_ids)},
        )
        by_id = {}
        for ref in refs.mappings():
            excerpt = " ".join((ref["body"] or "").split())[:140]
            if not excerpt:
                excerpt = ref["title"] or ("Photo or file" if ref["files"] else "Message")
            by_id[ref["id"]] = ReplyRef(id=ref["id"], author=ref["author"], excerpt=excerpt)
        for message, row in zip(messages, rows, strict=True):
            if row.get("reply_id"):
                message.reply_to = by_id.get(row["reply_id"]) or ReplyRef(
                    id=row["reply_id"], author="", excerpt="Deleted message"
                )
    if messages:
        reactions = await _reactions(db, group_id, [m.id for m in messages])
        for message in messages:
            message.reactions = reactions.get(message.id, [])
        files = await db.execute(
            text(
                "select id, message_id, filename, content_type, size_bytes, transcript, "
                "transcript_status from group_attachments "
                "where group_id = :gid and message_id = any(:ids) order by created_at"
            ),
            {"gid": group_id, "ids": [m.id for m in messages]},
        )
        by_message: dict[int, list[Attachment]] = {}
        for row in files.mappings():
            by_message.setdefault(row["message_id"], []).append(Attachment(**row))
        for message in messages:
            message.attachments = by_message.get(message.id, [])
    return messages


async def _reactions(db: UserDb, group_id: UUID, ids: list[int]) -> dict[int, list[Reaction]]:
    rows = await db.execute(
        text(
            "select message_id, emoji, array_agg(user_id order by created_at) as user_ids "
            "from group_reactions where group_id = :gid and message_id = any(:ids) "
            "group by message_id, emoji order by message_id, min(created_at)"
        ),
        {"gid": group_id, "ids": ids},
    )
    by_message: dict[int, list[Reaction]] = {}
    for row in rows.mappings():
        by_message.setdefault(row["message_id"], []).append(
            Reaction(emoji=row["emoji"], user_ids=row["user_ids"])
        )
    return by_message


async def _check_reply(db: UserDb, group_id: UUID, reply_to: int | None) -> int | None:
    if reply_to is None:
        return None
    found = (
        await db.execute(
            text("select 1 from group_messages where id = :id and group_id = :gid"),
            {"id": reply_to, "gid": group_id},
        )
    ).first()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The message you're replying to was deleted.",
        )
    return reply_to


def _transcribable(content_type: str) -> bool:
    """Voice notes and other audio are written out when the AI is set up."""
    return content_type.startswith("audio/") and bool(get_settings().openai_api_key)


# Detached background work (transcripts, live alerts), kept here so it isn't garbage-collected.


async def _start_transcript(
    user_id: str, group_id: UUID, attachment_id: UUID, filename: str, content_type: str, data: bytes
) -> None:
    """Starts writing out a voice note without holding up the request.

    Background tasks run before the request's transaction commits, so the work is detached: the
    message is saved and shown straight away, and the transcript follows a few seconds later.
    """
    background_work.spawn(
        _transcribe_voice_note(user_id, group_id, attachment_id, filename, content_type, data)
    )


async def _write_out(user_id: str, data: bytes, filename: str, content_type: str) -> str | None:
    """What was said, paid for by the student who sent it. None when they have no AI left: the
    note itself is still sent."""
    store = DatabaseUsageStore(get_sessionmaker())
    allowance = await read_allowance(store, user_id)
    if allowance.plan.paused or not allowance.remaining:
        return None
    async with metered(store, user_id, "voice"):
        return (await llm.transcribe(data, filename, content_type))[:20_000]


async def _transcribe_voice_note(
    user_id: str, group_id: UUID, attachment_id: UUID, filename: str, content_type: str, data: bytes
) -> None:
    """Writes out a voice note after it's posted, then shows the text to everyone in the group."""
    try:
        transcript = await _write_out(user_id, data, filename, content_type)
        outcome = "failed" if transcript is None else "done"
    except Exception:
        log.warning("Transcribing voice note %s failed", attachment_id, exc_info=True)
        transcript, outcome = None, "failed"
    # The note's row is committed when the request finishes; wait for it if we got here first.
    for _ in range(40):
        async with service_session(get_sessionmaker()) as db:
            saved = (
                await db.execute(
                    text(
                        "update group_attachments set transcript = :t, transcript_status = :s "
                        "where id = :id returning 1"
                    ),
                    {"t": transcript, "s": outcome, "id": attachment_id},
                )
            ).first()
        if saved:
            break
        await asyncio.sleep(0.25)
    else:
        return  # the message was deleted, or never saved
    await hub.publish(
        group_id,
        {
            "type": "transcript",
            "attachment_id": str(attachment_id),
            "text": transcript,
            "status": outcome,
        },
    )


def _announce(db: UserDb, group_id: UUID, event: dict[str, Any]) -> None:
    """Tells everyone with the group open, right after the change is saved (never before it, and
    never if saving fails), so the others' apps can already load what changed."""

    def publish(_session: object) -> None:
        background_work.spawn(hub.publish(group_id, event))

    sa_event.listen(db.sync_session, "after_commit", publish, once=True)


@router.post("/{group_id}/messages", status_code=status.HTTP_201_CREATED)
async def post_message(
    group_id: UUID, body: PostMessage, db: UserDb, background: BackgroundTasks
) -> Message:
    reply_to = await _check_reply(db, group_id, body.reply_to)
    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        "insert into group_messages (group_id, body, reply_to) "
                        "values (:gid, :body, :reply) "
                        "returning id, user_id, body, created_at, reply_to as reply_id"
                    ),
                    {"gid": group_id, "body": body.body.strip(), "reply": reply_to},
                )
            )
            .mappings()
            .one()
        )
    author = (
        await db.execute(
            text("select full_name from group_member_list(:gid) where user_id = :uid"),
            {"gid": group_id, "uid": row["user_id"]},
        )
    ).scalar_one_or_none()
    [message] = await _hydrate(db, group_id, [{**row, "author": author or "You"}])
    _announce(db, group_id, {"type": "new_messages", "id": message.id})
    return message


@router.post("/{group_id}/messages/{message_id}/reactions")
async def react(
    group_id: UUID, message_id: int, body: React, db: UserDb, background: BackgroundTasks
) -> list[Reaction]:
    """Adds your reaction, or takes it back if you already reacted with that emoji."""
    removed = (
        await db.execute(
            text(
                "delete from group_reactions where message_id = :mid and group_id = :gid "
                "and user_id = (select auth.uid()) and emoji = :emoji returning 1"
            ),
            {"mid": message_id, "gid": group_id, "emoji": body.emoji},
        )
    ).first()
    if removed is None:
        with db_errors():
            await db.execute(
                text(
                    "insert into group_reactions (message_id, group_id, emoji) "
                    "values (:mid, :gid, :emoji)"
                ),
                {"mid": message_id, "gid": group_id, "emoji": body.emoji},
            )
    reactions = (await _reactions(db, group_id, [message_id])).get(message_id, [])
    _announce(
        db,
        group_id,
        {
            "type": "reactions",
            "message_id": message_id,
            "reactions": [r.model_dump(mode="json") for r in reactions],
        },
    )
    return reactions


# Files in the chat --------------------------------------------------------------------------

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_FILES = 6

# What the chat accepts. Anything a browser would run (HTML, SVG, scripts) is refused.
ALLOWED_TYPES = {
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "application/pdf",
    "audio/mpeg",
    "audio/mp4",
    "audio/x-m4a",
    "audio/wav",
    "audio/x-wav",
    "audio/ogg",
    "audio/webm",
    "video/mp4",
    "video/webm",
    "video/quicktime",
    "text/plain",
    "text/markdown",
    "text/csv",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/zip",
    "application/x-zip-compressed",
}

# Browsers sometimes send a generic type; fall back to the file extension.
BY_EXTENSION = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
    "pdf": "application/pdf",
    "mp3": "audio/mpeg",
    "m4a": "audio/mp4",
    "wav": "audio/wav",
    "ogg": "audio/ogg",
    "mp4": "video/mp4",
    "webm": "video/webm",
    "mov": "video/quicktime",
    "txt": "text/plain",
    "md": "text/markdown",
    "csv": "text/csv",
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "ppt": "application/vnd.ms-powerpoint",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "zip": "application/zip",
}


def _file_type(file: UploadFile) -> str:
    declared = (file.content_type or "").split(";")[0].strip().lower()
    if declared in ALLOWED_TYPES:
        return declared
    extension = (file.filename or "").rsplit(".", 1)[-1].lower()
    guessed = BY_EXTENSION.get(extension)
    if guessed:
        return guessed
    raise HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail=f"{file.filename or 'This file'} can't be shared here. Send photos, PDFs, audio, "
        "video, Office documents, text or zip files.",
    )


@router.post("/{group_id}/messages/files", status_code=status.HTTP_201_CREATED)
async def post_files(
    group_id: UUID,
    db: UserDb,
    background: BackgroundTasks,
    files: Annotated[list[UploadFile], File()],
    user: Annotated[CurrentUser, Depends(get_current_user)],
    body: Annotated[str, Form(max_length=2_000)] = "",
    reply_to: Annotated[int | None, Form()] = None,
) -> Message:
    """Posts a message with up to six files (10 MB each) and an optional caption."""
    reply = await _check_reply(db, group_id, reply_to)
    if not files or len(files) > MAX_FILES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Attach between 1 and {MAX_FILES} files.",
        )
    prepared = []
    for file in files:
        kind = _file_type(file)
        data = await read_upload(file, user, MAX_FILE_BYTES)
        if len(data) > MAX_FILE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"{file.filename} is over 10 MB.",
            )
        if not data:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{file.filename} is empty.",
            )
        name = (file.filename or "file").replace("/", "_").replace("\\", "_")[-200:]
        prepared.append((name, kind, data))

    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        "insert into group_messages (group_id, body, reply_to) "
                        "values (:gid, :body, :reply) "
                        "returning id, user_id, body, created_at, reply_to as reply_id"
                    ),
                    {"gid": group_id, "body": body.strip(), "reply": reply},
                )
            )
            .mappings()
            .one()
        )
        attachments = []
        for name, kind, data in prepared:
            saved = (
                (
                    await db.execute(
                        text(
                            "insert into group_attachments (message_id, group_id, "
                            "filename, content_type, size_bytes, data, storage_path, "
                            "transcript_status) "
                            "values (:mid, :gid, :name, :kind, :size, :data, :path, :status) "
                            "returning id, filename, content_type, size_bytes, transcript_status"
                        ),
                        {
                            "mid": row["id"],
                            "gid": group_id,
                            "name": name,
                            "kind": kind,
                            "size": len(data),
                            "status": "pending" if _transcribable(kind) else None,
                            **(await _stash(group_id, name, kind, data)),
                        },
                    )
                )
                .mappings()
                .one()
            )
            attachments.append(Attachment(**saved))
            if _transcribable(kind):
                background.add_task(
                    _start_transcript, user.id, group_id, saved["id"], name, kind, data
                )
    author = (
        await db.execute(
            text("select full_name from group_member_list(:gid) where user_id = :uid"),
            {"gid": group_id, "uid": row["user_id"]},
        )
    ).scalar_one_or_none()
    [message] = await _hydrate(db, group_id, [{**row, "author": author or "You"}])
    _announce(db, group_id, {"type": "new_messages", "id": message.id})
    return message


@router.get("/{group_id}/files/{file_id}")
async def get_file(group_id: UUID, file_id: UUID, db: UserDb) -> Response:
    """The file's bytes, for members only (row-level security)."""
    row = (
        (
            await db.execute(
                text(
                    "select filename, content_type, data, storage_path from group_attachments "
                    "where id = :id and group_id = :gid"
                ),
                {"id": file_id, "gid": group_id},
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")
    safe_name = row["filename"].encode("ascii", "ignore").decode().replace('"', "") or "file"
    content = await file_store.load(row["data"], row["storage_path"])
    headers = {
        "Content-Disposition": f'attachment; filename="{safe_name}"',
        "Cache-Control": "private, max-age=3600",
    }
    if get_settings().vercel:
        # Vercel limits ordinary replies to 4.5 MB but not streamed ones.
        parts = (content[i : i + 256_000] for i in range(0, len(content), 256_000))
        return StreamingResponse(parts, media_type=row["content_type"], headers=headers)
    return Response(content=content, media_type=row["content_type"], headers=headers)


@router.delete("/{group_id}/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_message(
    group_id: UUID, message_id: int, db: UserDb, background: BackgroundTasks
) -> None:
    """Deletes one of your own messages, with its files."""
    deleted = (
        await db.execute(
            text(
                "delete from group_messages where id = :mid and group_id = :gid "
                "and user_id = (select auth.uid()) returning 1"
            ),
            {"mid": message_id, "gid": group_id},
        )
    ).first()
    if deleted is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    _announce(db, group_id, {"type": "message_deleted", "id": message_id})


# Sharing from subjects ----------------------------------------------------------------------

ResourceKind = Literal["document", "quiz", "deck", "summary"]


class Shareable(BaseModel):
    kind: ResourceKind
    id: UUID
    title: str
    subject_name: str
    detail: str
    created_at: datetime


class ShareResource(BaseModel):
    kind: ResourceKind
    id: UUID
    comment: str = Field(default="", max_length=2_000)


@router.get("/{group_id}/shareables")
async def list_shareables(group_id: UUID, db: UserDb) -> list[Shareable]:
    """Your own documents, quizzes, decks and summaries that can be shared into this group."""
    rows = await db.execute(
        text(
            "select * from ("
            " select 'document' as kind, d.id, d.filename as title, s.name as subject_name,"
            "  coalesce(d.page_count, 0)::text"
            "  || case when d.page_count = 1 then ' page' else ' pages' end as detail, d.created_at"
            "  from documents d join subjects s on s.id = d.subject_id"
            "  where d.user_id = (select auth.uid()) and d.kind = 'notes'"
            "  and d.status = 'completed'"
            " union all"
            " select 'quiz', q.id, q.title, s.name,"
            "  q.question_count::text || ' questions', q.created_at"
            "  from quizzes q join subjects s on s.id = q.subject_id"
            "  where q.user_id = (select auth.uid())"
            " union all"
            " select 'deck', k.id, k.title, s.name,"
            "  (select count(*) from flashcards f where f.deck_id = k.id)::text || ' cards',"
            "  k.created_at"
            "  from flashcard_decks k join subjects s on s.id = k.subject_id"
            "  where k.user_id = (select auth.uid())"
            " union all"
            " select 'summary', m.id, m.title, s.name,"
            "  case when m.cites_pages then 'cites pages' else 'summary' end, m.created_at"
            "  from summaries m join subjects s on s.id = m.subject_id"
            "  where m.user_id = (select auth.uid())"
            ") items order by created_at desc limit 150"
        )
    )
    # Being a member is checked when sharing; listing only shows the caller's own items.
    return [Shareable(**row) for row in rows.mappings()]


async def _snapshot(
    db: UserDb, sessions: Sessions, kind: str, item_id: UUID
) -> tuple[dict[str, Any], list]:
    """The shared copy of an item the caller owns, plus any file to attach."""
    not_found = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Nothing to share.")
    if kind == "quiz":
        head = (
            (
                await db.execute(
                    text(
                        "select q.title, s.name as subject from quizzes q join subjects s "
                        "on s.id = q.subject_id where q.id = :id "
                        "and q.user_id = (select auth.uid())"
                    ),
                    {"id": item_id},
                )
            )
            .mappings()
            .first()
        )
        if head is None:
            raise not_found
        # Students can't read quiz answers directly (they're checked on the server). Ownership was
        # confirmed above, so the answers are copied for the group to check themselves against.
        async with service_session(sessions) as service:
            questions = (
                (
                    await service.execute(
                        text(
                            "select question, options, correct_index, explanation, topic "
                            "from quiz_questions where quiz_id = :id order by position"
                        ),
                        {"id": item_id},
                    )
                )
                .mappings()
                .all()
            )
        return {"kind": "quiz", **head, "questions": [dict(q) for q in questions]}, []
    if kind == "deck":
        head = (
            (
                await db.execute(
                    text(
                        "select k.title, s.name as subject from flashcard_decks k join subjects s "
                        "on s.id = k.subject_id where k.id = :id "
                        "and k.user_id = (select auth.uid())"
                    ),
                    {"id": item_id},
                )
            )
            .mappings()
            .first()
        )
        if head is None:
            raise not_found
        cards = (
            (
                await db.execute(
                    text(
                        "select term as front, definition as back from flashcards "
                        "where deck_id = :id order by created_at"
                    ),
                    {"id": item_id},
                )
            )
            .mappings()
            .all()
        )
        return {"kind": "deck", **head, "cards": [dict(c) for c in cards]}, []
    if kind == "summary":
        row = (
            (
                await db.execute(
                    text(
                        "select m.title, s.name as subject, m.content, m.cites_pages "
                        "from summaries m "
                        "join subjects s on s.id = m.subject_id "
                        "where m.id = :id and m.user_id = (select auth.uid())"
                    ),
                    {"id": item_id},
                )
            )
            .mappings()
            .first()
        )
        if row is None:
            raise not_found
        return {"kind": "summary", **row, "content": row["content"][:40_000]}, []

    # A document: the original file when it was kept, otherwise its text.
    doc = (
        (
            await db.execute(
                text(
                    "select d.filename, d.page_count, s.name as subject, f.content_type, f.data, "
                    "f.storage_path, f.size_bytes "
                    "from documents d join subjects s on s.id = d.subject_id "
                    "left join document_files f on f.document_id = d.id "
                    "where d.id = :id and d.user_id = (select auth.uid())"
                ),
                {"id": item_id},
            )
        )
        .mappings()
        .first()
    )
    if doc is None:
        raise not_found
    if doc["content_type"] is not None and doc["size_bytes"] <= MAX_FILE_BYTES:
        original = await file_store.load(doc["data"], doc["storage_path"])
        files = [(doc["filename"], doc["content_type"], original)]
    else:
        chunks = (
            (
                await db.execute(
                    text(
                        "select content from document_chunks where document_id = :id "
                        "order by chunk_index"
                    ),
                    {"id": item_id},
                )
            )
            .scalars()
            .all()
        )
        body = "\n\n".join(chunks).encode("utf-8")[:MAX_FILE_BYTES]
        stem = doc["filename"].rsplit(".", 1)[0]
        files = [(f"{stem} (text).txt", "text/plain", body)]
    resource = {
        "kind": "document",
        "title": doc["filename"],
        "subject": doc["subject"],
        "pages": doc["page_count"],
    }
    return resource, files


@router.post("/{group_id}/messages/share", status_code=status.HTTP_201_CREATED)
async def share_resource(
    group_id: UUID,
    body: ShareResource,
    db: UserDb,
    sessions: Sessions,
    background: BackgroundTasks,
) -> Message:
    """Shares a copy of your quiz, deck, summary or document into the group chat."""
    resource, files = await _snapshot(db, sessions, body.kind, body.id)
    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        "insert into group_messages (group_id, body, resource) "
                        "values (:gid, :body, cast(:resource as jsonb)) "
                        "returning id, user_id, body, created_at, resource, reply_to as reply_id"
                    ),
                    {
                        "gid": group_id,
                        "body": body.comment.strip(),
                        "resource": json.dumps(resource),
                    },
                )
            )
            .mappings()
            .one()
        )
        attachments = []
        for name, kind, data in files:
            saved = (
                (
                    await db.execute(
                        text(
                            "insert into group_attachments (message_id, group_id, "
                            "filename, content_type, size_bytes, data, storage_path) "
                            "values (:mid, :gid, :name, :kind, :size, :data, :path) "
                            "returning id, filename, content_type, size_bytes"
                        ),
                        {
                            "mid": row["id"],
                            "gid": group_id,
                            "name": name[-200:],
                            "kind": kind,
                            "size": len(data),
                            **(await _stash(group_id, name, kind, data)),
                        },
                    )
                )
                .mappings()
                .one()
            )
            attachments.append(Attachment(**saved))
    author = (
        await db.execute(
            text("select full_name from group_member_list(:gid) where user_id = :uid"),
            {"gid": group_id, "uid": row["user_id"]},
        )
    ).scalar_one_or_none()
    [message] = await _hydrate(db, group_id, [{**row, "author": author or "You"}])
    _announce(db, group_id, {"type": "new_messages", "id": message.id})
    return message


# Saving shared items to your own subjects --------------------------------------------------

TEXT_TYPES = {"application/pdf", "text/plain", "text/markdown", "text/csv"}


class SaveToSubject(BaseModel):
    subject_id: UUID
    attachment_id: UUID | None = None
    """A file in the message to save; without it, the shared quiz, deck, summary or document."""


class Saved(BaseModel):
    kind: Literal["document", "quiz", "deck", "summary"]
    id: UUID
    subject_id: UUID
    title: str


def _unprocessable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=detail)


@router.post("/{group_id}/messages/{message_id}/save", status_code=status.HTTP_201_CREATED)
async def save_to_subject(
    group_id: UUID,
    message_id: int,
    body: SaveToSubject,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    sessions: Sessions,
    background: BackgroundTasks,
    store: Annotated[UsageStore, Depends(get_usage_store)],
) -> Saved:
    """Copies something shared in the chat into one of your subjects, as your own.

    Decks get fresh review schedules, quizzes can be taken and scored, summaries open in the
    Summary tab, and files (PDFs and text) are indexed so Ask notes and Ollie can use them.
    """
    async with user_session(sessions, user) as db:
        message = (
            (
                await db.execute(
                    text("select resource from group_messages where id = :mid and group_id = :gid"),
                    {"mid": message_id, "gid": group_id},
                )
            )
            .mappings()
            .first()
        )
        if message is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
        resource = message["resource"]
        attachment_id = body.attachment_id
        if attachment_id is None and (resource is None or resource.get("kind") == "document"):
            # A shared document travels as its file; save that.
            attachment_id = (
                await db.execute(
                    text(
                        "select id from group_attachments where message_id = :mid "
                        "order by created_at limit 1"
                    ),
                    {"mid": message_id},
                )
            ).scalar()
        file = None
        if attachment_id is not None:
            file = (
                (
                    await db.execute(
                        text(
                            "select filename, content_type, data, storage_path "
                            "from group_attachments where id = :id and message_id = :mid"
                        ),
                        {"id": attachment_id, "mid": message_id},
                    )
                )
                .mappings()
                .first()
            )
            if file is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")
        owned = (
            await db.execute(
                text("select 1 from subjects where id = :sid and user_id = (select auth.uid())"),
                {"sid": body.subject_id},
            )
        ).first()
    if owned is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Pick one of your own subjects."
        )

    if file is not None:
        if file["content_type"] not in TEXT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Only PDFs and text files can be saved to a subject. Download it instead.",
            )
        data = await file_store.load(file["data"], file["storage_path"])
        # Reading and indexing it uses AI, as an upload does.
        await check_quota(store, user.id)
        async with metered(store, user.id, "documents"):
            document = await add_document(
                sessions, user, background, body.subject_id, file["filename"], data
            )
        return Saved(
            kind="document", id=document.id, subject_id=body.subject_id, title=document.filename
        )

    if resource is None:
        raise _unprocessable("There's nothing to save here.")
    kind = resource.get("kind")
    title = str(resource.get("title") or "Shared from a group").strip()
    questions: list[dict[str, Any]] = []
    async with user_session(sessions, user) as db:
        with db_errors():
            if kind == "summary":
                new_id = (
                    await db.execute(
                        text(
                            "insert into summaries (subject_id, title, content, cites_pages) "
                            "values (:sid, :title, :content, :cites) returning id"
                        ),
                        {
                            "sid": body.subject_id,
                            "title": title[:160],
                            "content": str(resource.get("content") or "")[:60000] or title,
                            "cites": bool(resource.get("cites_pages")),
                        },
                    )
                ).scalar_one()
            elif kind == "deck":
                cards = [c for c in resource.get("cards") or [] if c.get("front") and c.get("back")]
                if not cards:
                    raise _unprocessable("This deck is empty.")
                new_id = (
                    await db.execute(
                        text(
                            "insert into flashcard_decks (subject_id, title) "
                            "values (:sid, :title) returning id"
                        ),
                        {"sid": body.subject_id, "title": title[:120]},
                    )
                ).scalar_one()
                await db.execute(
                    text(
                        "insert into flashcards (subject_id, deck_id, term, definition, "
                        "next_review) values (:sid, :deck, :front, :back, current_date)"
                    ),
                    [
                        {
                            "sid": body.subject_id,
                            "deck": new_id,
                            "front": str(c["front"]),
                            "back": str(c["back"]),
                        }
                        for c in cards
                    ],
                )
            elif kind == "quiz":
                questions = [
                    q
                    for q in resource.get("questions") or []
                    if isinstance(q.get("options"), list) and len(q["options"]) == 4
                ][:30]
                if not questions:
                    raise _unprocessable("This quiz is empty.")
                new_id = (
                    await db.execute(
                        text(
                            "insert into quizzes (subject_id, title, question_count) "
                            "values (:sid, :title, :n) returning id"
                        ),
                        {"sid": body.subject_id, "title": title[:120], "n": len(questions)},
                    )
                ).scalar_one()
            else:
                raise _unprocessable("This can't be saved.")
    if questions:
        # Students can't write quiz answers themselves (they're checked on the server).
        async with service_session(sessions) as service:
            await service.execute(
                text(
                    "insert into quiz_questions (quiz_id, user_id, position, question, options, "
                    "correct_index, explanation, topic) values (:quiz, :uid, :pos, :question, "
                    "cast(:options as jsonb), :correct, :explanation, :topic)"
                ),
                [
                    {
                        "quiz": new_id,
                        "uid": user.id,
                        "pos": position,
                        "question": str(q.get("question", "")),
                        "options": json.dumps([str(o) for o in q["options"]]),
                        "correct": min(3, max(0, int(q.get("correct_index") or 0))),
                        "explanation": str(q.get("explanation") or ""),
                        "topic": str(q.get("topic") or title)[:120],
                    }
                    for position, q in enumerate(questions, start=1)
                ],
            )
    return Saved(kind=kind, id=new_id, subject_id=body.subject_id, title=title)
