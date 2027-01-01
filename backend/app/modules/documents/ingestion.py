"""Turn an uploaded document into searchable chunks.

The job reads the saved original, reads any scanned pages with the vision model, chunks and
embeds the text, saves the chunks, then marks the document `completed` or `failed`. It runs as a
background task after the upload returns, and only needs the document's id, so a job cut short
by a restart is simply run again: `resume_stalled` picks up documents that have been processing
for too long, up to MAX_ATTEMPTS tries.
"""

import logging
from uuid import UUID

from fastapi.concurrency import run_in_threadpool
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core import files, llm, media, ocr
from app.core.pdf import PdfError, extract_pdf
from app.core.slides import SlidesError, extract_slides
from app.core.usage import DatabaseUsageStore, metered
from app.core.word import WordError, extract_docx, is_docx
from app.db.session import service_session
from app.modules.documents.chunking import chunk_pages

log = logging.getLogger(__name__)

STALLED_MINUTES = 20
MAX_ATTEMPTS = 3
NO_TEXT = "No text could be read from this file, not even from its scanned pages."


class _Unreadable(Exception):
    """The file has no usable text; the message is safe to show the student."""


async def _pages(
    data: bytes, kind: str, filename: str, transcript: str | None = None
) -> tuple[list[str], list[int]]:
    """Text per page, with scanned pages read by OCR, and the pages that stayed empty.

    A deck gives one page per slide; a recording is transcribed into a single page.
    """
    if kind == "pptx":
        try:
            slides = await run_in_threadpool(extract_slides, data)
        except SlidesError as exc:
            raise _Unreadable(str(exc)) from exc
        return slides, [n for n, slide in enumerate(slides, start=1) if not slide]
    if kind == "image":
        try:
            seen = transcript or await ocr.read_picture(data)
        except ocr.PictureError as exc:
            raise _Unreadable(str(exc)) from exc
        return [seen], []
    if kind == "audio":
        said = transcript or await llm.transcribe_lecture(
            data, media.audio_type(data, filename) or "audio/mpeg"
        )
        if not said:
            raise _Unreadable("No speech could be heard in this recording.")
        return [said], []
    if kind != "pdf" and is_docx(data):
        try:
            written = await run_in_threadpool(extract_docx, data)
        except WordError as exc:
            raise _Unreadable(str(exc)) from exc
        return written, [n for n, page in enumerate(written, start=1) if not page]
    if kind != "pdf":
        return [data.decode("utf-8", errors="replace")], []
    try:
        extracted = await run_in_threadpool(extract_pdf, data)
    except PdfError as exc:
        raise _Unreadable(str(exc)) from exc
    pages = list(extracted.pages)
    if extracted.empty_pages:
        scanned = await ocr.read_scanned_pages(data, extracted.empty_pages)
        for number, page_text in scanned.items():
            pages[number - 1] = page_text
    empty = [number for number, page_text in enumerate(pages, start=1) if not page_text]
    return pages, empty


async def _process(factory: async_sessionmaker[AsyncSession], document_id: UUID) -> None:
    try:
        async with service_session(factory) as db:
            row = (
                (
                    await db.execute(
                        text(
                            "select d.user_id, d.subject_id, d.format, d.filename, d.transcript, "
                            "f.data, f.storage_path "
                            "from documents d join document_files f on f.document_id = d.id "
                            "where d.id = :id and d.status = 'processing'"
                        ),
                        {"id": document_id},
                    )
                )
                .mappings()
                .first()
            )
        if row is None:  # deleted meanwhile, or already finished
            return
        data = await files.load(row["data"], row["storage_path"])
        pages, empty = await _pages(data, row["format"], row["filename"], row["transcript"])
        if not any(page.strip() for page in pages):
            raise _Unreadable(NO_TEXT)
        chunks = chunk_pages(pages)
        vectors = await llm.embed([chunk.text for chunk in chunks])
        async with service_session(factory) as db:
            # A retried job starts clean.
            await db.execute(
                text("delete from document_chunks where document_id = :id"), {"id": document_id}
            )
            if chunks:
                await db.execute(
                    text(
                        "insert into document_chunks (document_id, user_id, subject_id, "
                        "chunk_index, content, page_start, page_end, token_estimate, embedding) "
                        "values (:document_id, :user_id, :subject_id, :chunk_index, :content, "
                        ":page_start, :page_end, :token_estimate, "
                        "cast(:embedding as extensions.vector))"
                    ),
                    [
                        {
                            "document_id": document_id,
                            "user_id": row["user_id"],
                            "subject_id": row["subject_id"],
                            "chunk_index": chunk.index,
                            "content": chunk.text,
                            "page_start": chunk.page_start,
                            "page_end": chunk.page_end,
                            "token_estimate": chunk.token_estimate,
                            "embedding": llm.as_vector(vector),
                        }
                        for chunk, vector in zip(chunks, vectors, strict=True)
                    ],
                )
            await db.execute(
                text(
                    "update documents set status = 'completed', chunk_count = :n, "
                    "page_count = :pages, empty_pages = :empty, failure_reason = null "
                    "where id = :id"
                ),
                {"n": len(chunks), "pages": len(pages), "empty": empty, "id": document_id},
            )
    except Exception as exc:
        if not isinstance(exc, _Unreadable | llm.AIUnavailable | files.StorageError):
            log.exception("Indexing document %s failed", document_id)
        reason = (
            str(exc)
            if isinstance(exc, _Unreadable | llm.AIUnavailable | files.StorageError)
            else "Something went wrong while processing this file. Try uploading it again."
        )
        async with service_session(factory) as db:
            await db.execute(
                text("update documents set status = 'failed', failure_reason = :r where id = :id"),
                {"r": reason, "id": document_id},
            )


async def process_document(
    factory: async_sessionmaker[AsyncSession], document_id: UUID, user_id: str
) -> None:
    """The job, with its AI cost counted toward the student's daily budget."""
    async with metered(DatabaseUsageStore(factory), user_id, "documents"):
        await _process(factory, document_id)


async def resume_stalled(factory: async_sessionmaker[AsyncSession]) -> int:
    """Runs again the documents whose job stopped (the server restarted mid-way).

    Claimed rows get a fresh start time, so two servers never take the same one. Returns how many
    were picked up.
    """
    async with service_session(factory) as db:
        await db.execute(
            text(
                "update documents set status = 'failed', failure_reason = :reason "
                "where status = 'processing' and processing_attempts >= :max "
                "and coalesce(processing_started_at, created_at) "
                "< now() - make_interval(mins => :mins)"
            ),
            {
                "reason": "Processing this file kept stopping. Try uploading it again.",
                "max": MAX_ATTEMPTS,
                "mins": STALLED_MINUTES,
            },
        )
        claimed = (
            await db.execute(
                text(
                    "update documents set processing_started_at = now(), "
                    "processing_attempts = processing_attempts + 1 "
                    "where id in (select id from documents where status = 'processing' "
                    "and coalesce(processing_started_at, created_at) "
                    "< now() - make_interval(mins => :mins) "
                    "for update skip locked limit 20) returning id, user_id"
                ),
                {"mins": STALLED_MINUTES},
            )
        ).all()
    for document_id, user_id in claimed:
        log.info("Resuming document %s", document_id)
        await process_document(factory, document_id, str(user_id))
    return len(claimed)
