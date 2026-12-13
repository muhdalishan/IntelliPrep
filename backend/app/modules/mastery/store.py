"""Recording answers and reading back what the app knows about a student.

`record` is called by the server after it has checked an answer (quiz attempts, timed exams).
A wrong answer adds a miss to the topic's weak point; STREAK_TO_FIX right answers in a row clear
the weak point, which then shows as fixed.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.mastery.engine import (
    STREAK_TO_FIX,
    ChapterState,
    Result,
    chapters,
)

_UPSERT_WEAK = text(
    "insert into weak_topics (user_id, subject_id, topic, origin) "
    "values (:uid, :sid, :topic, :origin) "
    "on conflict (user_id, subject_id, topic) do update set "
    "misses = weak_topics.misses + 1, last_missed_at = now() "
    "returning (xmax = 0) as is_new"
)


@dataclass(frozen=True)
class Outcome:
    topic: str
    correct: bool
    chapter: str | None = None


@dataclass
class Recorded:
    new_weak: list[str]
    fixed: list[str]


async def record(
    db: AsyncSession, user_id: str, subject_id: UUID, outcomes: list[Outcome], origin: str
) -> Recorded:
    """Saves checked answers. `db` must be a service session (students can't write results)."""
    outcomes = [o for o in outcomes if o.topic.strip()]
    if not outcomes:
        return Recorded([], [])
    await db.execute(
        text(
            "insert into topic_results (user_id, subject_id, topic, correct, origin) "
            "values (:uid, :sid, :topic, :correct, :origin)"
        ),
        [
            {
                "uid": user_id,
                "sid": subject_id,
                "topic": o.topic.strip()[:200],
                "correct": o.correct,
                "origin": origin,
            }
            for o in outcomes
        ],
    )
    chaptered = {o.topic.strip()[:200]: o.chapter.strip()[:200] for o in outcomes if o.chapter}
    if chaptered:
        await db.execute(
            text(
                "insert into topic_chapters (user_id, subject_id, topic, chapter) "
                "values (:uid, :sid, :topic, :chapter) on conflict do nothing"
            ),
            [
                {"uid": user_id, "sid": subject_id, "topic": t, "chapter": c}
                for t, c in chaptered.items()
            ],
        )
    new_weak: list[str] = []
    weak_origin = "exam" if origin == "exam" else "quiz"
    for topic in dict.fromkeys(o.topic.strip()[:200] for o in outcomes if not o.correct):
        params = {"uid": user_id, "sid": subject_id, "topic": topic, "origin": weak_origin}
        if (await db.execute(_UPSERT_WEAK, params)).scalar():
            new_weak.append(topic)
    fixed: list[str] = []
    for topic in dict.fromkeys(o.topic.strip()[:200] for o in outcomes if o.correct):
        recent = (
            (
                await db.execute(
                    text(
                        "select correct from topic_results "
                        "where user_id = :uid and subject_id = :sid "
                        "and lower(topic) = lower(:topic) "
                        "order by created_at desc, id desc limit :n"
                    ),
                    {"uid": user_id, "sid": subject_id, "topic": topic, "n": STREAK_TO_FIX},
                )
            )
            .scalars()
            .all()
        )
        if len(recent) == STREAK_TO_FIX and all(recent):
            cleared = (
                await db.execute(
                    text(
                        "delete from weak_topics where user_id = :uid and subject_id = :sid "
                        "and lower(topic) = lower(:topic) returning 1"
                    ),
                    {"uid": user_id, "sid": subject_id, "topic": topic},
                )
            ).first()
            if cleared:
                fixed.append(topic)
    return Recorded(new_weak, fixed)


@dataclass
class Knowledge:
    """Everything the app knows about one student in one subject."""

    results: list[Result]
    states: list[ChapterState]
    outline_documents: list[UUID]
    has_outline: bool
    subtopics: dict[str, list[str]]
    """Subtopics under each topic of the map, keyed by the topic in lower case."""
    outline_updated_at: datetime | None


async def knowledge(db: AsyncSession, subject_id: UUID) -> Knowledge:
    """Read as the student (RLS keeps it to their own results)."""
    rows = await db.execute(
        text(
            "select topic, correct, created_at from topic_results "
            "where subject_id = :sid and user_id = (select auth.uid())"
        ),
        {"sid": subject_id},
    )
    results = [Result(r.topic, r.correct, r.created_at) for r in rows]
    assigned = {
        r.topic: r.chapter
        for r in await db.execute(
            text(
                "select topic, chapter from topic_chapters "
                "where subject_id = :sid and user_id = (select auth.uid())"
            ),
            {"sid": subject_id},
        )
    }
    outline_row = (
        await db.execute(
            text(
                "select chapters, document_ids, subtopics, updated_at from subject_outlines "
                "where subject_id = :sid and user_id = (select auth.uid())"
            ),
            {"sid": subject_id},
        )
    ).first()
    outline = (
        [(c["name"], list(c.get("topics", []))) for c in outline_row.chapters]
        if outline_row
        else []
    )
    return Knowledge(
        results=results,
        states=chapters(results, outline, assigned),
        outline_documents=list(outline_row.document_ids) if outline_row else [],
        has_outline=outline_row is not None,
        subtopics={
            str(topic).lower(): [str(s) for s in subs if isinstance(s, str)]
            for topic, subs in (outline_row.subtopics or {}).items()
            if isinstance(subs, list)
        }
        if outline_row
        else {},
        outline_updated_at=outline_row.updated_at if outline_row else None,
    )


def now() -> datetime:
    return datetime.now(UTC)
