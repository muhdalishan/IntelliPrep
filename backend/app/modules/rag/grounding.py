"""Grounding: putting the student's own notes behind every AI feature.

Any feature that knows which subject the student is in can ask for the passages of that subject's
indexed documents that match what it's about to write (a typed topic, a question to the tutor).
The passages go to the model labelled with their file and page, and come back to the app as
sources, so the student can see where an answer or a quiz came from.

Searching is a help, never a requirement: no documents, nothing relevant, or a failed search all
just mean the feature works as it did before, from the topic alone.
"""

import logging
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core import llm
from app.core.schemas import MAX_NOTES_CHARS, NotesRequest
from app.core.security import CurrentUser
from app.db.session import user_session
from app.modules.rag.search import Passage, hybrid_search

log = logging.getLogger(__name__)

MIN_SCORE = 0.02  # below this a passage matched only weakly in one of the two searches
TOPIC_PASSAGES = 10


class Source(BaseModel):
    document_id: UUID
    filename: str
    page_start: int
    page_end: int


def pages(start: int, end: int) -> str:
    return f"p. {start}" if start == end else f"pp. {start}-{end}"


async def find_passages(
    sessions: async_sessionmaker[AsyncSession],
    user: CurrentUser,
    subject_id: UUID | None,
    query: str,
    k: int,
    *,
    embed_text: str | None = None,
) -> list[Passage]:
    """Passages from the student's documents that match `query`, best first.

    `subject_id=None` searches every subject they can see. `embed_text` lets the meaning search
    use more context than the word search (a follow-up question plus the one before it).
    """
    try:
        async with user_session(sessions, user) as db:
            if subject_id is not None:
                indexed = await db.execute(
                    text("select 1 from document_chunks where subject_id = :sid limit 1"),
                    {"sid": subject_id},
                )
            else:
                indexed = await db.execute(text("select 1 from document_chunks limit 1"))
            if indexed.first() is None:
                return []
            [vector] = await llm.embed([embed_text or query])
            passages = await hybrid_search(db, subject_id, query, vector, k)
    except Exception:
        log.warning("Searching the student's notes failed", exc_info=True)
        return []
    return [p for p in passages if p.score >= MIN_SCORE]


def labelled(passages: list[Passage], *, numbered: bool = False) -> str:
    """Passages as plain text, each headed by its file and pages (or a [number])."""
    blocks = []
    for number, p in enumerate(passages, start=1):
        where = f"{p.filename}, {pages(p.page_start, p.page_end)}"
        blocks.append(f"[{number}] {where}\n{p.content}" if numbered else f"({where})\n{p.content}")
    return "\n\n".join(blocks)


def sources(passages: list[Passage], limit: int = 6) -> list[Source]:
    """The distinct file-and-page ranges the passages came from, best first."""
    unique: dict[tuple[UUID, int, int], Source] = {}
    for p in passages:
        unique.setdefault(
            (p.document_id, p.page_start, p.page_end),
            Source(
                document_id=p.document_id,
                filename=p.filename,
                page_start=p.page_start,
                page_end=p.page_end,
            ),
        )
    return list(unique.values())[:limit]


async def ground(
    sessions: async_sessionmaker[AsyncSession], user: CurrentUser, body: NotesRequest
) -> list[Source]:
    """When only a topic was typed in an account subject, works from the notes on that topic.

    Fills `body.text` with the matching passages (in document and page order, so a summary reads
    in sequence) and returns where they came from. Leaves the request alone otherwise.
    """
    topic = (body.focus or "").strip()
    if body.subject_id is None or body.text.strip() or not topic:
        return []
    passages = await find_passages(sessions, user, body.subject_id, topic, TOPIC_PASSAGES)
    if not passages:
        return []
    in_order = sorted(passages, key=lambda p: (p.filename, p.page_start, p.page_end))
    body.text = labelled(in_order)[:MAX_NOTES_CHARS]
    return sources(passages)
