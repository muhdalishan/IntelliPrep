"""The mastery rules: topic status, chapters, readiness, the pathway and the student profile."""

from datetime import UTC, datetime, timedelta

from app.modules.mastery.engine import (
    OTHER,
    Result,
    chapters,
    focus_topics,
    pathway,
    profile,
    readiness,
    status_for,
    topic_state,
)

NOW = datetime(2026, 12, 5, 12, tzinfo=UTC)


def answers(topic: str, pattern: str, days_ago: int = 0) -> list[Result]:
    """'1' right, '0' wrong, oldest first, an hour apart."""
    start = NOW - timedelta(days=days_ago, hours=len(pattern))
    return [Result(topic, c == "1", start + timedelta(hours=i)) for i, c in enumerate(pattern)]


def newest_first(results: list[Result]) -> list[Result]:
    return sorted(results, key=lambda r: r.at, reverse=True)


def test_status_thresholds() -> None:
    assert status_for(0, 0, 0) == "untested"
    assert status_for(0.2, 5, 3) == "strong"  # three right in a row beats an old record
    assert status_for(0.8, 3, 0) == "strong"
    assert status_for(0.8, 2, 0) == "good"  # too few answers to call it strong
    assert status_for(0.6, 5, 0) == "good"
    assert status_for(0.4, 5, 0) == "shaky"
    assert status_for(0.2, 5, 0) == "weak"


def test_a_weak_point_turned_around_counts_as_fixed_and_improving() -> None:
    state = topic_state("Heaps", "Trees", newest_first(answers("Heaps", "00000111")))
    assert state.status == "strong" and state.streak == 3
    assert state.was_weak and state.trend == "improving"
    assert state.score == 0.6  # last five: 0 0 1 1 1
    assert state.attempts == 8 and state.correct == 3


def test_chapters_follow_the_outline_and_place_every_topic() -> None:
    results = (
        answers("AVL rotations", "0010") + answers("Hashing", "111") + answers("Recursion", "1")
    )
    outline = [
        ("Trees", ["AVL rotations", "Heaps"]),
        ("Hash tables", ["Hashing"]),
        ("Graphs", ["BFS"]),
    ]
    states = chapters(results, outline, {})
    assert [c.name for c in states] == ["Trees", "Hash tables", "Graphs", OTHER]
    trees = states[0]
    assert (trees.tested, trees.total) == (1, 2)
    assert [t.topic for t in trees.topics] == ["AVL rotations", "Heaps"]  # untested last
    assert trees.topics[0].status == "weak"
    assert states[2].status == "untested"
    assert states[3].topics[0].topic == "Recursion"
    # Untested chapters pull readiness down: (0.25 + 1 + 0 + 1) / 4
    assert readiness(states) == 0.56


def test_topic_names_match_ignoring_case() -> None:
    states = chapters(answers("avl ROTATIONS", "11"), [("Trees", ["AVL rotations"])], {})
    assert len(states) == 1 and states[0].topics[0].attempts == 2


def test_pathway_order_fix_then_try_then_strengthen_then_refresh() -> None:
    results = (
        answers("AVL rotations", "000")
        + answers("Heaps", "10")
        + answers("Hashing", "111", days_ago=10)
    )
    outline = [
        ("Trees", ["AVL rotations", "Heaps"]),
        ("Hash tables", ["Hashing"]),
        ("Graphs", ["BFS"]),
    ]
    steps = pathway(chapters(results, outline, {}), NOW)
    assert [(s.kind, s.topic or s.chapter) for s in steps] == [
        ("fix", "AVL rotations"),
        ("try", "Graphs"),
        ("strengthen", "Heaps"),
        ("refresh", "Hashing"),
    ]
    assert steps[0].reason == "0 of 3 right so far; last seen today."


def test_profile_speaks_plainly() -> None:
    results = answers("AVL rotations", "0000", days_ago=9) + answers("Hashing", "1111")
    outline = [("Trees", ["AVL rotations"]), ("Hash tables", ["Hashing"]), ("Graphs", ["BFS"])]
    who = profile(results, chapters(results, outline, {}), NOW)
    assert who.answered == 8 and who.accuracy == 0.5
    assert (who.strongest, who.weakest) == ("Hash tables", "Trees")
    assert (who.accuracy_this_week, who.accuracy_last_week) == (1.0, 0.0)
    assert who.summary == (
        "You've answered 8 questions and got 50% right. You're strongest in Hash tables. "
        "Trees needs the most work. 1 chapter is not tested yet. "
        "This week you're 100 points better than last week."
    )
    assert profile([], [], NOW).summary.startswith("Take a quiz")


def test_focus_topics_weak_first() -> None:
    results = answers("Heaps", "10") + answers("AVL rotations", "000") + answers("Hashing", "11")
    assert focus_topics(chapters(results, [], {})) == ["AVL rotations", "Heaps"]


def test_a_tagged_chapter_missing_from_the_outline_is_added_before_other() -> None:
    results = answers("Stacks", "1") + answers("Recursion", "0")
    states = chapters(results, [("Trees", ["Heaps"])], {"Stacks": "Linear structures"})
    assert [c.name for c in states] == ["Trees", "Linear structures", OTHER]
