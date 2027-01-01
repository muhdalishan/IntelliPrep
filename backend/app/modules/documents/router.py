"""Document ingestion: uploads, parsing, chunking, processing status.

Two ways in:
- /extract reads a PDF, deck or recording in memory and returns its text, for subjects
  that still live in the browser. Nothing is stored.
- POST /documents saves a document (PDF, text, deck, picture or lecture recording) to an
  account subject and indexes it for search: the record
  is created as the student (so RLS checks they own the subject) and the original is kept (in
  Storage when it's set up), then the ingestion job reads scanned pages, chunks and embeds it in
  the background and sets its status.
"""

import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    Form,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import text

from app.core import files, llm, media, ocr
from app.core.config import get_settings
from app.core.schemas import MAX_NOTES_CHARS
from app.core.security import CurrentUser, get_current_user
from app.core.slides import SlidesError, extract_slides, is_pptx
from app.core.usage import AIQuota
from app.core.word import WordError, extract_docx, is_docx
from app.db.errors import db_errors
from app.db.session import Sessions, UserDb, user_session
from app.modules.documents.chunking import chunk_pages
from app.modules.documents.ingestion import process_document
from app.modules.documents.parsing import PdfError, extract_pdf
from app.modules.uploads.router import read_upload

router = APIRouter(prefix="/documents", tags=["documents"])

MAX_UPLOAD_BYTES = 25 * 1024 * 1024
DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
TEXT_SUFFIXES = (".txt", ".md", ".csv")

DocumentStatus = Literal["uploaded", "processing", "completed", "failed"]


class ExtractedDocument(BaseModel):
    filename: str
    page_count: int
    empty_pages: list[int]
    """Pages that are still empty after scanned pages were read (blank, or unreadable)."""
    chunk_count: int
    text: str
    """All text, each page introduced by a "--- Page N ---" line (Slide N for decks) for citing."""


class StoredDocument(BaseModel):
    id: UUID
    subject_id: UUID
    filename: str
    format: Literal["pdf", "text", "pptx", "audio", "image"]
    status: DocumentStatus
    failure_reason: str | None
    page_count: int | None
    empty_pages: list[int]
    chunk_count: int
    created_at: datetime
    transcript: str | None = None
    """A recording's or picture's text, returned once on upload."""
    owned: bool


async def _read_upload(file: UploadFile, user: CurrentUser) -> bytes:
    data = await read_upload(file, user, MAX_UPLOAD_BYTES)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="This file is over 25 MB. Split it or compress it and try again.",
        )
    return data


Format = Literal["pdf", "text", "pptx", "audio", "image"]


async def _pages_of(data: bytes, filename: str) -> tuple[Format, list[str], list[int]]:
    """The file's text, page by page, checked by its content rather than its name."""
    if data.startswith(b"%PDF-"):
        try:
            extracted = await run_in_threadpool(extract_pdf, data)
        except PdfError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
            ) from exc
        return "pdf", extracted.pages, extracted.empty_pages
    if is_pptx(data):
        try:
            slides = await run_in_threadpool(extract_slides, data)
        except SlidesError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
            ) from exc
        return "pptx", slides, [n for n, slide in enumerate(slides, start=1) if not slide]
    if is_docx(data):
        try:
            # Saved as "text", the kind it is read as; its content type says it's a Word file.
            written = await run_in_threadpool(extract_docx, data)
        except WordError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
            ) from exc
        return "text", written, [n for n, page in enumerate(written, start=1) if not page]
    if media.image_type(data):
        try:
            seen = await ocr.read_picture(data)
        except ocr.PictureError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
            ) from exc
        except llm.AIUnavailable as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
            ) from exc
        if not seen:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="No notes could be read in this picture. Try a sharper, well-lit photo.",
            )
        return "image", [seen], []
    if mime := media.audio_type(data, filename):
        try:
            said = await llm.transcribe_lecture(data, mime)
        except llm.AIUnavailable as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
            ) from exc
        if not said:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="No speech could be heard in this recording.",
            )
        return "audio", [said], []
    if filename.lower().endswith(TEXT_SUFFIXES):
        return "text", [data.decode("utf-8", errors="replace")], []
    raise HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail="Upload a PDF, a Word document (.docx), a PowerPoint deck (.pptx), a "
        "picture, a lecture recording or a text file.",
    )


@router.post("/extract", dependencies=[AIQuota])
async def extract_document(
    file: UploadFile, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> ExtractedDocument:
    """A PDF, deck or recording read in memory, for subjects that still live in the browser."""
    data = await _read_upload(file, user)
    filename = file.filename or "document"
    if not (
        data.startswith(b"%PDF-")
        or is_pptx(data)
        or is_docx(data)
        or media.image_type(data)
        or media.audio_type(data, filename)
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This file isn't a PDF, a Word document, a PowerPoint deck, a picture or a "
            "recording.",
        )
    kind, pages, _ = await _pages_of(data, filename)
    pages = list(pages)
    if kind == "pdf":
        empty = [number for number, page in enumerate(pages, start=1) if not page]
        if empty:
            scanned = await ocr.read_scanned_pages(data, empty)
            for number, page_text in scanned.items():
                pages[number - 1] = page_text
    chunks = await run_in_threadpool(chunk_pages, pages)
    label = {"pptx": "Slide", "audio": "Recording", "image": "Picture"}.get(kind, "Page")
    text_ = "\n\n".join(
        f"--- {label} {number} ---\n{page}" for number, page in enumerate(pages, start=1) if page
    )
    return ExtractedDocument(
        filename=filename,
        page_count=len(pages),
        empty_pages=[number for number, page in enumerate(pages, start=1) if not page],
        chunk_count=len(chunks),
        text=text_,
    )


_SELECT = (
    "select id, subject_id, filename, format, status, failure_reason, page_count, empty_pages, "
    "chunk_count, created_at, user_id = (select auth.uid()) as owned from documents "
)


@router.post("", status_code=status.HTTP_202_ACCEPTED, dependencies=[AIQuota])
async def upload_document(
    subject_id: Annotated[UUID, Form()],
    file: UploadFile,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    sessions: Sessions,
    background: BackgroundTasks,
) -> StoredDocument:
    data = await _read_upload(file, user)
    return await add_document(sessions, user, background, subject_id, file.filename or "", data)


async def add_document(
    sessions: Sessions,
    user: CurrentUser,
    background: BackgroundTasks,
    subject_id: UUID,
    filename: str,
    data: bytes,
) -> StoredDocument:
    """Saves a file to a subject the student owns and indexes it in the background.

    Used by uploads and by "save to my subject" from a group chat.
    """
    filename = filename.strip()[:200] or "document"
    kind, pages, empty_pages = await _pages_of(data, filename)
    if not any(page.strip() for page in pages) and not (
        kind == "pdf" and await run_in_threadpool(ocr.has_scans, data, empty_pages)
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="No text could be read from this file, and it has no scanned pages to read.",
        )

    # Kept, so the indexing job doesn't pay to read the same recording or picture again.
    read_once = pages[0] if kind in ("audio", "image") else None
    document_id = uuid4()
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", filename)
    path = f"documents/{user.id}/{subject_id}/{document_id}/{safe_name}"
    content_type = {
        "pdf": "application/pdf",
        "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "audio": media.audio_type(data, filename) or "audio/mpeg",
        "image": media.image_type(data) or "image/jpeg",
    }.get(kind, DOCX_TYPE if is_docx(data) else "text/plain")
    try:
        stored, storage_path = await files.stash(path, data, content_type)
    except files.StorageError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    # Committed before the background job starts, so the job always finds the row.
    async with user_session(sessions, user) as db:
        with db_errors():
            row = (
                (
                    await db.execute(
                        text(
                            "insert into documents (id, subject_id, filename, storage_path, "
                            "format, status, page_count, empty_pages, transcript, "
                            "processing_started_at, processing_attempts) values (:id, :sid, "
                            ":filename, :path, :format, 'processing', :pages, :empty, :transcript, "
                            "now(), 1) "
                            "returning id, subject_id, filename, format, status, failure_reason, "
                            "page_count, empty_pages, chunk_count, created_at"
                        ),
                        {
                            "id": document_id,
                            "sid": subject_id,
                            "filename": filename,
                            "path": path,
                            "format": kind,
                            "pages": len(pages),
                            "empty": empty_pages,
                            "transcript": read_once,
                        },
                    )
                )
                .mappings()
                .one()
            )
            # Keep the original too, so it can be shared into a group as the file itself.
            await db.execute(
                text(
                    "insert into document_files (document_id, content_type, size_bytes, data, "
                    "storage_path) values (:id, :type, :size, :data, :storage_path)"
                ),
                {
                    "id": document_id,
                    "type": content_type,
                    "size": len(data),
                    "data": stored,
                    "storage_path": storage_path,
                },
            )
    background.add_task(process_document, sessions, document_id, user.id)
    return StoredDocument(**row, owned=True, transcript=read_once)


@router.get("")
async def list_documents(subject_id: UUID, db: UserDb) -> list[StoredDocument]:
    rows = await db.execute(
        text(_SELECT + "where subject_id = :sid order by created_at desc"), {"sid": subject_id}
    )
    return [StoredDocument(**row) for row in rows.mappings()]


class DocumentText(BaseModel):
    text: str


@router.get("/{document_id}/text")
async def document_text(document_id: UUID, db: UserDb) -> DocumentText:
    """What was read from a document, so notes added on one device can be used on another."""
    rows = await db.execute(
        text(
            "select c.content from document_chunks c join documents d on d.id = c.document_id "
            "where d.id = :id and d.status = 'completed' order by c.chunk_index"
        ),
        {"id": document_id},
    )
    content = "\n\n".join(rows.scalars())
    if not content:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    return DocumentText(text=content[:MAX_NOTES_CHARS])


@router.get("/{document_id}/file")
async def document_file(document_id: UUID, db: UserDb) -> Response:
    """The original file, for previews. Row-level security keeps it to the student who added it."""
    row = (
        (
            await db.execute(
                text(
                    "select d.filename, f.content_type, f.data, f.storage_path "
                    "from document_files f join documents d on d.id = f.document_id "
                    "where d.id = :id"
                ),
                {"id": document_id},
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")
    try:
        content = await files.load(row["data"], row["storage_path"])
    except files.StorageError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    safe_name = re.sub(r"[^A-Za-z0-9 ._-]+", "_", row["filename"])
    headers = {
        "Content-Disposition": f'attachment; filename="{safe_name}"',
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
    }
    if get_settings().vercel:
        # Vercel limits ordinary replies to 4.5 MB but not streamed ones.
        parts = (content[i : i + 256_000] for i in range(0, len(content), 256_000))
        return StreamingResponse(parts, media_type=row["content_type"], headers=headers)
    return Response(content=content, media_type=row["content_type"], headers=headers)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: UUID, db: UserDb) -> None:
    """Deletes the document and, through the foreign key, all its chunks and embeddings."""
    deleted = (
        await db.execute(
            text("delete from documents where id = :id returning 1"), {"id": document_id}
        )
    ).first()
    if deleted is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
