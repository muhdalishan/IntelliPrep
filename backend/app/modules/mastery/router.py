"""What the app knows about the student: mastery by chapter and topic, and what to do next.

- GET /mastery/overview: every subject (or one) with its readiness, chapters, topics, the
  pathway and a short profile of the student. No AI calls.
- POST /mastery/{subject_id}/outline: reads the subject's notes and maps its chapters, their
  key topics and each topic's subtopics (one AI call), and files the topics already tested under
  those chapters. The overview says when the notes changed since the last map (`outline_stale`).
  The same map, with the student's level on every topic, is the subject's mind map.
- GET and POST /mastery/{subject_id}/maps, DELETE /mastery/maps/{map_id}: more mind maps, each made
  from the notes and the topic the student picks (one AI call each).
"""

import json
import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import llm
from app.core.security import CurrentUser, get_current_user
from app.core.usage import AIQuota
from app.db.errors import db_errors
from app.db.session import Sessions, UserDb, from_json, user_session
from app.modules.mastery import engine
from app.modules.mastery.store import Knowledge, knowledge, knowledge_of, now

router = APIRouter(prefix="/mastery", tags=["mastery"])

OUTLINE_MATERIAL_CHARS = 48_000

OUTLINE_INSTRUCTIONS = """You map a university course from the student's own notes.
List the chapters the notes cover, in teaching order: 3 to 12 chapters, each named the way a
lecturer would (2-6 words, no numbering), each with 2 to 8 key topics (2-5 words each) that an
exam could ask about, and under each topic 0 to 5 subtopics: the specific ideas, rules, methods,
types or examples the notes teach under it, each named like a short heading (1-5 words, e.g.
"Linear probing", not a sentence or a description). Only use what is in the notes.
Then put each of the student's already-tested topics into the one chapter it belongs to, using
your chapter names exactly. If a tested topic fits no chapter, leave it out."""


class TopicOut(BaseModel):
    topic: str
    status: engine.Status
    score: float
    attempts: int
    correct: int
    streak: int
    trend: engine.Trend
    last_seen: datetime | None
    fixed: bool
    subtopics: list[str] = Field(default_factory=list)
    """From the notes, for the mind map."""


class ChapterOut(BaseModel):
    name: str
    status: engine.Status
    score: float
    tested: int
    total: int
    topics: list[TopicOut]


class StepOut(BaseModel):
    kind: Literal["fix", "try", "strengthen", "refresh"]
    title: str
    reason: str
    topic: str | None
    chapter: str


class ProfileOut(BaseModel):
    answered: int
    accuracy: float
    accuracy_this_week: float | None
    accuracy_last_week: float | None
    strongest: str | None
    weakest: str | None
    fixed: list[str]
    summary: str


class Source(BaseModel):
    id: UUID
    filename: str
    in_map: bool
    """The map was made from this document (False: uploaded since)."""


class SubjectMastery(BaseModel):
    subject_id: UUID
    name: str
    color: str | None
    readiness: float
    counts: dict[str, int]
    """Topics per status: strong, good, shaky, weak, untested."""
    chapters: list[ChapterOut]
    pathway: list[StepOut]
    profile: ProfileOut
    has_notes: bool
    has_outline: bool
    outline_stale: bool
    outline_updated_at: datetime | None
    sources: list[Source]
    """The subject's processed documents."""


class Overview(BaseModel):
    subjects: list[SubjectMastery]


def _subject(row, known: Knowledge, files: list) -> SubjectMastery:  # noqa: ANN001 - a result row
    documents = sorted(f.id for f in files)
    in_map = set(known.outline_documents)
    at = now()
    states = known.states
    counts = dict.fromkeys(("strong", "good", "shaky", "weak", "untested"), 0)
    for chapter in states:
        for topic in chapter.topics:
            counts[topic.status] += 1
    who = engine.profile(known.results, states, at)
    return SubjectMastery(
        subject_id=row.id,
        name=row.name,
        color=row.color,
        readiness=engine.readiness(states),
        counts=counts,
        chapters=[
            ChapterOut(
                name=c.name,
                status=c.status,
                score=c.score,
                tested=c.tested,
                total=c.total,
                topics=[
                    TopicOut(
                        topic=t.topic,
                        status=t.status,
                        score=t.score,
                        attempts=t.attempts,
                        correct=t.correct,
                        streak=t.streak,
                        trend=t.trend,
                        last_seen=t.last_seen,
                        fixed=t.was_weak,
                        subtopics=known.subtopics.get(t.topic.lower(), []),
                    )
                    for t in c.topics
                ],
            )
            for c in states
        ],
        pathway=[StepOut(**vars(s)) for s in engine.pathway(states, at)],
        profile=ProfileOut(**vars(who)),
        has_notes=bool(documents),
        has_outline=known.has_outline,
        outline_stale=bool(documents) and sorted(known.outline_documents) != documents,
        outline_updated_at=known.outline_updated_at,
        sources=[Source(id=f.id, filename=f.filename, in_map=f.id in in_map) for f in files],
    )


@router.get("/overview")
async def overview(db: UserDb, subject_id: UUID | None = None) -> Overview:
    rows = (
        await db.execute(
            text(
                "select id, name, color from subjects "
                "where cast(:sid as uuid) is null or id = :sid order by created_at"
            ),
            {"sid": subject_id},
        )
    ).all()
    if subject_id is not None and not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found.")
    ids = [row.id for row in rows]
    known = await knowledge_of(db, ids)
    files = defaultdict(list)
    if ids:
        for file in await db.execute(
            text(
                "select id, filename, subject_id from documents "
                "where subject_id = any(cast(:sids as uuid[])) "
                "and status = 'completed' order by created_at"
            ),
            {"sids": ids},
        ):
            files[file.subject_id].append(file)
    return Overview(subjects=[_subject(row, known[row.id], files[row.id]) for row in rows])


class _Chapter(BaseModel):
    name: str
    topics: list[str]


class _MapTopic(BaseModel):
    name: str
    subtopics: list[str]


class _MapChapter(BaseModel):
    name: str
    topics: list[_MapTopic]


class _Assignment(BaseModel):
    topic: str
    chapter: str


class _Outline(BaseModel):
    chapters: list[_MapChapter]
    assignments: list[_Assignment]


class OutlineOut(BaseModel):
    chapters: list[_Chapter]


def _material(rows) -> str:  # noqa: ANN001 - result rows
    """Notes for the map, a fair share from every document, in page order."""
    by_document: dict[UUID, list] = {}
    for row in rows:
        by_document.setdefault(row.document_id, []).append(row)
    share = OUTLINE_MATERIAL_CHARS // max(len(by_document), 1)
    parts = []
    for chunks in by_document.values():
        text_, used = [], 0
        step = max(1, len(chunks) // max(1, share // 1200))  # spread over the whole document
        for chunk in chunks[::step]:
            piece = chunk.content[:1200]
            if used + len(piece) > share:
                break
            text_.append(f"(p. {chunk.page_start}) {piece}")
            used += len(piece)
        parts.append(f"## {chunks[0].filename}\n" + "\n".join(text_))
    return "\n\n".join(parts)


@dataclass
class _Drawn:
    chapters: list[_Chapter]
    subtopics: dict[str, list[str]]
    assignments: dict[str, str]
    """The chapter each tested topic belongs to."""


async def _draw(chunks, tested: list[str], topic: str | None = None) -> _Drawn:  # noqa: ANN001
    """Chapters, topics and subtopics of these notes (one AI call)."""
    only = f"Map only what the notes say about this topic: {topic}\n\n" if topic else ""
    tested_list = "\n".join(f"- {t}" for t in tested[:80]) or "(none yet)"
    result = await llm.generate_structured(
        OUTLINE_INSTRUCTIONS,
        f"Tested topics:\n{tested_list}\n\n{only}" + llm.as_notes(_material(chunks)),
        _Outline,
        max_output_tokens=8000,
    )
    outline: list[_Chapter] = []
    subtopics: dict[str, list[str]] = {}
    for c in result.chapters:
        if not c.name.strip() or len(outline) == 12:
            continue
        topics: list[str] = []
        for t in c.topics:
            name = t.name.strip()[:120]
            if not name or name.lower() in {x.lower() for x in topics} or len(topics) == 8:
                continue
            topics.append(name)
            subs = list(dict.fromkeys(s.strip()[:120] for s in t.subtopics if s.strip()))[:5]
            if subs:
                subtopics.setdefault(name, subs)
        outline.append(_Chapter(name=c.name.strip()[:120], topics=topics))
    if not outline:
        raise llm.AIUnavailable("Couldn't map the chapters from these notes. Try again.")
    names = {c.name for c in outline}
    known_topics = {t.lower(): t for t in tested}
    assignments = {
        known_topics[a.topic.strip().lower()]: a.chapter.strip()
        for a in result.assignments
        if a.topic.strip().lower() in known_topics and a.chapter.strip() in names
    }
    return _Drawn(outline, subtopics, assignments)


@router.post("/{subject_id}/outline", dependencies=[AIQuota])
async def build_outline(
    subject_id: UUID,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    sessions: Sessions,
) -> OutlineOut:
    async with user_session(sessions, user) as db:
        if (
            await db.execute(text("select 1 from subjects where id = :id"), {"id": subject_id})
        ).first() is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found.")
        chunks = (
            await db.execute(
                text(
                    "select c.document_id, d.filename, c.page_start, c.content "
                    "from document_chunks c join documents d on d.id = c.document_id "
                    "where c.subject_id = :sid and d.status = 'completed' "
                    "order by d.created_at, c.chunk_index"
                ),
                {"sid": subject_id},
            )
        ).all()
        tested = (
            (
                await db.execute(
                    text(
                        "select distinct topic from topic_results "
                        "where subject_id = :sid and user_id = (select auth.uid())"
                    ),
                    {"sid": subject_id},
                )
            )
            .scalars()
            .all()
        )
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Upload notes to this subject first, so its chapters can be read from them.",
        )
    documents = sorted({c.document_id for c in chunks})
    drawn = await _draw(chunks, list(tested))
    async with user_session(sessions, user) as db:
        with db_errors():
            await db.execute(
                text(
                    "insert into subject_outlines (subject_id, chapters, subtopics, document_ids) "
                    "values (:sid, cast(:chapters as jsonb), cast(:subtopics as jsonb), :docs) "
                    "on conflict (user_id, subject_id) do update set "
                    "chapters = excluded.chapters, subtopics = excluded.subtopics, "
                    "document_ids = excluded.document_ids, updated_at = now()"
                ),
                {
                    "sid": subject_id,
                    "chapters": json.dumps([c.model_dump() for c in drawn.chapters]),
                    "subtopics": json.dumps(drawn.subtopics),
                    "docs": documents,
                },
            )
            if drawn.assignments:
                await db.execute(
                    text(
                        "insert into topic_chapters (subject_id, topic, chapter) "
                        "values (:sid, :topic, :chapter) on conflict (user_id, subject_id, topic) "
                        "do update set chapter = excluded.chapter"
                    ),
                    [
                        {"sid": subject_id, "topic": t, "chapter": c}
                        for t, c in drawn.assignments.items()
                    ],
                )
    return OutlineOut(chapters=drawn.chapters)


MOST_MAPS = 30


class NewMap(BaseModel):
    document_ids: list[UUID] = Field(min_length=1, max_length=100)
    topic: str | None = Field(default=None, max_length=200)


class MindMap(BaseModel):
    id: UUID
    title: str
    topic: str | None
    chapters: list[_MapChapter]
    document_ids: list[UUID]
    created_at: datetime


_MAP_COLUMNS = "id, title, topic, chapters, subtopics, document_ids, created_at"


def _map_out(row) -> MindMap:  # noqa: ANN001 - a result row
    subtopics = from_json(row.subtopics)
    return MindMap(
        id=row.id,
        title=row.title,
        topic=row.topic,
        chapters=[
            _MapChapter(
                name=c["name"],
                topics=[_MapTopic(name=t, subtopics=subtopics.get(t, [])) for t in c["topics"]],
            )
            for c in from_json(row.chapters)
        ],
        document_ids=row.document_ids,
        created_at=row.created_at,
    )


@router.get("/{subject_id}/maps")
async def list_maps(subject_id: UUID, db: UserDb) -> list[MindMap]:
    rows = await db.execute(
        text(
            f"select {_MAP_COLUMNS} from mind_maps "  # noqa: S608 - fixed text
            "where subject_id = :sid order by created_at desc"
        ),
        {"sid": subject_id},
    )
    return [_map_out(row) for row in rows]


def _about(chunks, topic: str):  # noqa: ANN001, ANN202 - result rows
    """The pages that mention the topic, or all of them when its words are never used."""
    words = [w for w in re.findall(r"\w+", topic.lower()) if len(w) > 2]
    return [c for c in chunks if any(w in c.content.lower() for w in words)] or chunks


@router.post("/{subject_id}/maps", dependencies=[AIQuota], status_code=status.HTTP_201_CREATED)
async def make_map(
    subject_id: UUID,
    body: NewMap,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    sessions: Sessions,
) -> MindMap:
    topic = (body.topic or "").strip() or None
    async with user_session(sessions, user) as db:
        made = await db.scalar(
            text("select count(*) from mind_maps where subject_id = :sid"), {"sid": subject_id}
        )
        if made >= MOST_MAPS:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A subject can keep {MOST_MAPS} mind maps. Delete one first.",
            )
        chunks = (
            await db.execute(
                text(
                    "select c.document_id, d.filename, c.page_start, c.content "
                    "from document_chunks c join documents d on d.id = c.document_id "
                    "where c.subject_id = :sid and d.status = 'completed' "
                    "and d.id = any(cast(:docs as uuid[])) order by d.created_at, c.chunk_index"
                ),
                {"sid": subject_id, "docs": body.document_ids},
            )
        ).all()
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Pick at least one note that has finished being read.",
        )
    names = list(dict.fromkeys(c.filename for c in chunks))
    more = f" and {len(names) - 1} more" if len(names) > 1 else ""
    title = topic or f"{names[0][: 200 - len(more)]}{more}"
    drawn = await _draw(_about(chunks, topic) if topic else chunks, [], topic)
    async with user_session(sessions, user) as db:
        with db_errors():
            row = (
                await db.execute(
                    text(
                        "insert into mind_maps "  # noqa: S608 - fixed text
                        "(subject_id, title, topic, chapters, subtopics, document_ids) values "
                        "(:sid, :title, :topic, cast(:chapters as jsonb), "
                        f"cast(:subtopics as jsonb), :docs) returning {_MAP_COLUMNS}"
                    ),
                    {
                        "sid": subject_id,
                        "title": title,
                        "topic": topic,
                        "chapters": json.dumps([c.model_dump() for c in drawn.chapters]),
                        "subtopics": json.dumps(drawn.subtopics),
                        "docs": sorted({c.document_id for c in chunks}),
                    },
                )
            ).one()
    return _map_out(row)


@router.delete("/maps/{map_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_map(map_id: UUID, db: UserDb) -> None:
    gone = await db.execute(
        text("delete from mind_maps where id = :id returning 1"), {"id": map_id}
    )
    if gone.first() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mind map not found.")


class Focus(BaseModel):
    """What a new quiz on this subject should lean on."""

    weak: list[str] = Field(default_factory=list)
    untested_chapters: list[str] = Field(default_factory=list)
    chapters: list[str] = Field(default_factory=list)


async def focus_for(db: AsyncSession, subject_id: UUID) -> Focus:
    """Read as the student: their weak and shaky topics, and the chapters to test next."""
    known = await knowledge(db, subject_id)
    flagged = (
        (
            await db.execute(
                text(
                    "select topic from weak_topics where subject_id = :sid "
                    "and user_id = (select auth.uid()) order by misses desc, last_missed_at desc "
                    "limit 5"
                ),
                {"sid": subject_id},
            )
        )
        .scalars()
        .all()
    )
    weak = list(dict.fromkeys([*engine.focus_topics(known.states), *flagged]))[:5]
    return Focus(
        weak=weak,
        untested_chapters=[
            c.name for c in known.states if c.status == "untested" and c.name != engine.OTHER
        ][:4],
        chapters=[c.name for c in known.states if c.name != engine.OTHER],
    )
