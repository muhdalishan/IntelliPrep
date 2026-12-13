"""How well a student knows each topic and chapter, worked out from their answers.

Pure functions, no database or AI, so the rules are easy to test and explain:

- A topic's score is the share of its last RECENT answers that were right.
- Status: strong (3 right in a row, or 80%+ over 3+ answers), good (60%+), shaky (40%+), weak.
- A chapter's score is the average of its tested topics; readiness for the subject counts
  untested chapters as 0, so it rises only by actually being tested on everything.
- The pathway puts weak topics first, then chapters never tested, then shaky topics, then
  strong topics that haven't been seen for a while.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Literal

RECENT = 5
STREAK_TO_FIX = 3
STALE_DAYS = 7
OTHER = "Other topics"

Status = Literal["strong", "good", "shaky", "weak", "untested"]
Trend = Literal["improving", "slipping", "steady"]


@dataclass(frozen=True)
class Result:
    topic: str
    correct: bool
    at: datetime


@dataclass
class TopicState:
    topic: str
    chapter: str
    status: Status
    score: float
    attempts: int
    correct: int
    streak: int
    trend: Trend
    last_seen: datetime | None
    was_weak: bool
    """Had wrong answers before its current run of right ones (a fixed weak point)."""


@dataclass
class ChapterState:
    name: str
    status: Status
    score: float
    tested: int
    total: int
    topics: list[TopicState] = field(default_factory=list)


@dataclass
class Step:
    kind: Literal["fix", "try", "strengthen", "refresh"]
    title: str
    reason: str
    topic: str | None
    chapter: str


def status_for(score: float, attempts: int, streak: int) -> Status:
    if attempts == 0:
        return "untested"
    if streak >= STREAK_TO_FIX or (score >= 0.8 and attempts >= 3):
        return "strong"
    if score >= 0.6:
        return "good"
    if score >= 0.4:
        return "shaky"
    return "weak"


def topic_state(topic: str, chapter: str, newest_first: list[Result]) -> TopicState:
    recent = newest_first[:RECENT]
    earlier = newest_first[RECENT : RECENT * 2]
    score = sum(r.correct for r in recent) / len(recent) if recent else 0.0
    streak = 0
    for result in newest_first:
        if not result.correct:
            break
        streak += 1
    trend: Trend = "steady"
    if len(earlier) >= 2:
        before = sum(r.correct for r in earlier) / len(earlier)
        if score - before >= 0.2:
            trend = "improving"
        elif before - score >= 0.2:
            trend = "slipping"
    return TopicState(
        topic=topic,
        chapter=chapter,
        status=status_for(score, len(newest_first), streak),
        score=round(score, 2),
        attempts=len(newest_first),
        correct=sum(r.correct for r in newest_first),
        streak=streak,
        trend=trend,
        last_seen=newest_first[0].at if newest_first else None,
        was_weak=streak >= STREAK_TO_FIX and any(not r.correct for r in newest_first),
    )


def _key(text: str) -> str:
    return " ".join(text.lower().split())


def chapters(
    results: list[Result],
    outline: list[tuple[str, list[str]]],
    assigned: dict[str, str],
) -> list[ChapterState]:
    """Chapters in the outline's order, each with its topics, tested or not.

    `assigned` maps tested topics to chapters (a chapter missing from the outline is added
    after it); topics with no chapter go under OTHER, which always comes last.
    Outline topics that match a tested topic (ignoring case) are the same topic.
    """
    by_topic: dict[str, list[Result]] = defaultdict(list)
    names: dict[str, str] = {}
    for result in sorted(results, key=lambda r: r.at, reverse=True):
        by_topic[_key(result.topic)].append(result)
        names.setdefault(_key(result.topic), result.topic)
    chapter_of = {_key(t): c for t, c in assigned.items()}

    order = [name for name, _ in outline]
    members: dict[str, list[str]] = {name: [] for name in order}
    for name, topics in outline:
        for topic in topics:
            if _key(topic) not in {_key(t) for t in members[name]}:
                members[name].append(topic)
    placed = {_key(t) for topics in members.values() for t in topics}
    for key in by_topic:
        chapter = chapter_of.get(key)
        if key in placed:
            continue
        if not chapter:
            chapter = OTHER
        if chapter not in members:  # a chapter a question was tagged with, or OTHER
            members[chapter] = []
            order.append(chapter)
        members[chapter].append(names[key])
        placed.add(key)

    if OTHER in order:
        order.remove(OTHER)
        order.append(OTHER)
    out = []
    for name in order:
        topics = [topic_state(t, name, by_topic.get(_key(t), [])) for t in members[name]]
        if not topics:
            continue
        tested = [t for t in topics if t.attempts]
        score = sum(t.score for t in tested) / len(tested) if tested else 0.0
        attempts = sum(t.attempts for t in tested)
        status: Status = status_for(score, attempts, 0) if tested else "untested"
        topics.sort(key=lambda t: (t.attempts == 0, t.score, -t.attempts))
        out.append(ChapterState(name, status, round(score, 2), len(tested), len(topics), topics))
    return out


def readiness(states: list[ChapterState]) -> float:
    """0–1: how ready the student is for the whole subject; untested chapters count as 0."""
    if not states:
        return 0.0
    return round(sum(c.score for c in states) / len(states), 2)


def _ago(when: datetime | None, now: datetime) -> str:
    if when is None:
        return "never"
    days = (now - when).days
    return "today" if days <= 0 else "yesterday" if days == 1 else f"{days} days ago"


def pathway(states: list[ChapterState], now: datetime, limit: int = 6) -> list[Step]:
    topics = [t for c in states for t in c.topics]
    steps: list[Step] = []
    for t in sorted(
        (t for t in topics if t.status == "weak"), key=lambda t: (t.score, -t.attempts)
    ):
        steps.append(
            Step(
                "fix",
                f"Fix {t.topic}",
                f"{t.correct} of {t.attempts} right so far; last seen {_ago(t.last_seen, now)}.",
                t.topic,
                t.chapter,
            )
        )
    for c in states:
        if c.status == "untested" and c.name != OTHER:
            steps.append(
                Step(
                    "try",
                    f"Test yourself on {c.name}",
                    "You haven't been tested on this chapter yet, so its level is unknown.",
                    None,
                    c.name,
                )
            )
    for t in sorted((t for t in topics if t.status == "shaky"), key=lambda t: t.score):
        steps.append(
            Step(
                "strengthen",
                f"Strengthen {t.topic}",
                f"About half right ({t.correct} of {t.attempts}); one more practice round helps.",
                t.topic,
                t.chapter,
            )
        )
    stale = now - timedelta(days=STALE_DAYS)
    for t in topics:
        if t.status == "strong" and t.last_seen and t.last_seen < stale:
            steps.append(
                Step(
                    "refresh",
                    f"Keep {t.topic} fresh",
                    f"You know it well, but last practised {_ago(t.last_seen, now)}.",
                    t.topic,
                    t.chapter,
                )
            )
    return steps[:limit]


@dataclass
class Profile:
    answered: int
    accuracy: float
    accuracy_this_week: float | None
    accuracy_last_week: float | None
    strongest: str | None
    weakest: str | None
    fixed: list[str]
    summary: str


def profile(results: list[Result], states: list[ChapterState], now: datetime) -> Profile:
    """What the app knows about the student, in numbers and in a few plain sentences."""
    week, fortnight = now - timedelta(days=7), now - timedelta(days=14)
    this_week = [r for r in results if r.at >= week]
    last_week = [r for r in results if fortnight <= r.at < week]

    def share(rs: list[Result]) -> float | None:
        return round(sum(r.correct for r in rs) / len(rs), 2) if rs else None

    tested = [c for c in states if c.tested]
    strongest = max(tested, key=lambda c: c.score).name if tested else None
    weakest = min(tested, key=lambda c: c.score).name if len(tested) > 1 else None
    if weakest == strongest:
        weakest = None
    fixed = [t.topic for c in states for t in c.topics if t.was_weak]
    accuracy = share(results) or 0.0

    sentences: list[str] = []
    if not results:
        sentences.append("Take a quiz or a timed exam and I'll start learning what you know.")
    else:
        sentences.append(
            f"You've answered {len(results)} question{'s' if len(results) != 1 else ''} "
            f"and got {round(accuracy * 100)}% right."
        )
        if strongest:
            sentences.append(f"You're strongest in {strongest}.")
        if weakest:
            sentences.append(f"{weakest} needs the most work.")
        untested = [c.name for c in states if c.status == "untested" and c.name != OTHER]
        if untested:
            sentences.append(
                f"{len(untested)} chapter{'s are' if len(untested) != 1 else ' is'} not tested yet."
            )
        now_share, then_share = share(this_week), share(last_week)
        if now_share is not None and then_share is not None:
            change = round((now_share - then_share) * 100)
            if change >= 5:
                sentences.append(f"This week you're {change} points better than last week.")
            elif change <= -5:
                sentences.append(f"This week you're {-change} points lower than last week.")
        if fixed:
            sentences.append(
                f"You've turned {len(fixed)} weak point{'s' if len(fixed) != 1 else ''} around."
            )
    return Profile(
        answered=len(results),
        accuracy=accuracy,
        accuracy_this_week=share(this_week),
        accuracy_last_week=share(last_week),
        strongest=strongest,
        weakest=weakest,
        fixed=fixed,
        summary=" ".join(sentences),
    )


def focus_topics(states: list[ChapterState], limit: int = 5) -> list[str]:
    """The topics a new quiz should lean on: weak first, then shaky."""
    topics = [t for c in states for t in c.topics if t.status in ("weak", "shaky")]
    topics.sort(key=lambda t: (t.status != "weak", t.score, -t.attempts))
    return [t.topic for t in topics[:limit]]
