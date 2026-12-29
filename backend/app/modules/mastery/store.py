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

from app.db.session import from_json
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


_KNOWLEDGE = text(
    """
    select x.id as subject_id,
      (select coalesce(json_agg(json_build_array(topic, correct, created_at)), '[]')
        from topic_results where subject_id = x.id and user_id = (select auth.uid())) as results,
      (select coalesce(json_object_agg(topic, chapter), '{}')
        from topic_chapters where subject_id = x.id and user_id = (select auth.uid())) as assigned,
      (select row_to_json(o) from (
        select chapters, document_ids, subtopics, updated_at from subject_outlines
        where subject_id = x.id and user_id = (select auth.uid())) o) as outline
    from unnest(cast(:sids as uuid[])) as x(id)
    """
)


async def knowledge_of(db: AsyncSession, subject_ids: list[UUID]) -> dict[UUID, Knowledge]:
    """Several subjects in one question. Read as the student (RLS keeps it to their own results)."""
    if not subject_ids:
        return {}
    rows = await db.execute(_KNOWLEDGE, {"sids": subject_ids})
    return {row.subject_id: _known(row) for row in rows}


async def knowledge(db: AsyncSession, subject_id: UUID) -> Knowledge:
    return (await knowledge_of(db, [subject_id]))[subject_id]


def _known(row) -> Knowledge:  # noqa: ANN001 - a result row
    results = [
        Result(topic, correct, datetime.fromisoformat(at))
        for topic, correct, at in from_json(row.results)
    ]
    saved = from_json(row.outline)
    outline = [(c["name"], list(c.get("topics", []))) for c in saved["chapters"]] if saved else []
    return Knowledge(
        results=results,
        states=chapters(results, outline, from_json(row.assigned)),
        outline_documents=[UUID(d) for d in saved["document_ids"]] if saved else [],
        has_outline=saved is not None,
        subtopics={
            str(topic).lower(): [str(s) for s in subs if isinstance(s, str)]
            for topic, subs in (saved["subtopics"] or {}).items()
            if isinstance(subs, list)
        }
        if saved
        else {},
        outline_updated_at=datetime.fromisoformat(saved["updated_at"]) if saved else None,
    )


def now() -> datetime:
    return datetime.now(UTC)
