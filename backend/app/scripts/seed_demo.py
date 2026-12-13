"""Fill one account with realistic study data, so every screen has something to show in a demo.

The account must exist already (sign up in the app first). The script never creates accounts and
makes no AI calls. It replaces that account's own subjects (and everything under them) and its
reminders, so run it only on a demo account:

    uv run python -m app.scripts.seed_demo --email demo@example.com
    uv run python -m app.scripts.seed_demo --dev ali        # local database, dev student "ali"

It uses DATABASE_URL like the server does ("local" starts the local Postgres).
"""

import argparse
import asyncio
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.security import DEV_USERS
from app.core.streaks import local_today
from app.db.session import get_sessionmaker

TODAY = local_today("Asia/Karachi")
NOW = datetime.now(UTC)

SUBJECTS: list[dict[str, Any]] = [
    {
        "name": "Data Structures and Algorithms",
        "instructor": "Dr. Ayesha Malik",
        "credits": 3,
        "color": "bg-primary-500",
        "exam_in_days": 24,
        "schedule": [
            {"day": "Monday", "time": "09:00", "room": "Lab 3", "type": "Lecture"},
            {"day": "Wednesday", "time": "11:00", "room": "Lab 3", "type": "Lab"},
        ],
        "tasks": [
            ("AVL tree rotations", "mastered"),
            ("Heaps and heap sort", "practiced"),
            ("Dijkstra's shortest path", "learning"),
            ("Hash table collisions", "todo"),
            ("Graph traversal: BFS and DFS", "practiced"),
        ],
        "cards": [
            (
                "Balance factor",
                "Height of the left subtree minus the height of the right subtree; "
                "an AVL tree keeps it at -1, 0 or 1.",
            ),
            ("Heap property", "In a max-heap every parent is at least as large as its children."),
            (
                "Dijkstra's algorithm",
                "Finds shortest paths from one source in a graph with "
                "non-negative weights, using a priority queue.",
            ),
            ("Load factor", "Number of stored keys divided by the number of buckets."),
            (
                "BFS",
                "Visits vertices level by level using a queue; finds shortest paths in "
                "unweighted graphs.",
            ),
            ("Big-O of heap insert", "O(log n): the new key bubbles up at most the tree's height."),
        ],
        "quiz": [
            (
                "Which rotation fixes a left-right imbalance in an AVL tree?",
                ["Single right", "Single left", "Left then right", "No rotation"],
                2,
                "Rotate the child left, then the node right.",
                "AVL rotations",
            ),
            (
                "What does Dijkstra's algorithm need from edge weights?",
                ["They are integers", "They are non-negative", "They are unique", "Nothing"],
                1,
                "Negative edges break its greedy choice.",
                "Shortest paths",
            ),
            (
                "Time to build a heap from n items with heapify?",
                ["O(n)", "O(n log n)", "O(log n)", "O(n^2)"],
                0,
                "Bottom-up heapify is linear.",
                "Heaps",
            ),
            (
                "Which structure does BFS use?",
                ["Stack", "Queue", "Heap", "Set"],
                1,
                "BFS explores level by level.",
                "Graphs",
            ),
            (
                "Open addressing resolves collisions by…",
                ["Chaining lists", "Probing other slots", "Resizing only", "Ignoring them"],
                1,
                "It looks for another free slot in the table.",
                "Hashing",
            ),
        ],
        "missed": [3, 4],  # question positions answered wrongly in the attempt
        # Chapters as mapped from the notes, and two weeks of answers ("1" right, "0" wrong,
        # oldest first) so "My progress" has a real picture to show.
        "outline": [
            ("Trees and balancing", ["AVL rotations", "Heaps", "Binary search trees"]),
            ("Graphs", ["Graphs", "Shortest paths", "Minimum spanning trees"]),
            ("Hashing", ["Hashing", "Hash functions"]),
            ("Sorting", ["Merge sort", "Quick sort"]),
        ],
        # Subtopics for the mind map.
        "subtopics": {
            "AVL rotations": ["Balance factor", "LL and RR rotations", "LR and RL rotations"],
            "Heaps": ["Heapify", "Heap sort", "Priority queues"],
            "Binary search trees": ["Insertion", "Deletion", "In-order traversal"],
            "Graphs": ["Adjacency list", "BFS", "DFS"],
            "Shortest paths": ["Dijkstra's algorithm", "Bellman-Ford", "Negative edges"],
            "Minimum spanning trees": ["Prim's algorithm", "Kruskal's algorithm"],
            "Hashing": ["Chaining", "Open addressing", "Load factor"],
            "Hash functions": ["Division method", "Multiplication method"],
            "Merge sort": ["Divide and conquer", "O(n log n) proof"],
            "Quick sort": ["Pivot choice", "Partitioning", "Worst case"],
        },
        "history": [
            ("AVL rotations", "Trees and balancing", "0100111", 13),
            ("Heaps", "Trees and balancing", "1101", 9),
            ("Binary search trees", "Trees and balancing", "1111", 12),
            ("Graphs", "Graphs", "0101", 6),
            ("Shortest paths", "Graphs", "0010", 4),
            ("Hashing", "Hashing", "0001", 3),
            ("Hash functions", "Hashing", "11", 8),
        ],
        "papers": {
            2023: [
                ("Q1", "Insert 10, 20, 30, 25, 28 into an AVL tree and show each rotation.", 10),
                ("Q2", "Run Dijkstra's algorithm from A on the graph and give the table.", 15),
                ("Q3", "Explain linear probing with an example.", 5),
            ],
            2024: [
                ("Q1", "Delete 40 from the given AVL tree and rebalance it.", 10),
                ("Q2", "Prove Dijkstra's algorithm fails with a negative edge.", 10),
                ("Q4", "Build a max-heap from the array and sort it.", 10),
            ],
            2025: [
                ("Q1", "Show the AVL tree after inserting 5, 3, 4.", 8),
                ("Q3", "Compare chaining and open addressing.", 6),
                ("Q5", "Trace Dijkstra's algorithm on the city map.", 12),
            ],
        },
        "predictions": [
            ("AVL tree rotations", 0.86, ["avl"]),
            ("Dijkstra's shortest path", 0.74, ["dijkstra"]),
            ("Hash table collision handling", 0.52, ["probing", "chaining"]),
            ("Heaps and heap sort", 0.35, ["heap"]),
        ],
        "summary": (
            "Balanced trees and shortest paths",
            "## AVL trees\nAn AVL tree keeps every node's balance factor at -1, 0 or 1. After an "
            "insert or delete, the first unbalanced node is fixed with a single or double "
            "rotation.\n\n## Dijkstra's algorithm\nRepeatedly takes the closest unvisited vertex "
            "from a priority queue and relaxes its edges. It needs non-negative weights.\n\n"
            "## Exam tips\n- Draw the tree after every rotation.\n- Keep the distance table neat; "
            "examiners mark each step.",
        ),
    },
    {
        "name": "Database Systems",
        "instructor": "Sir Usman Tariq",
        "credits": 3,
        "color": "bg-emerald-500",
        "exam_in_days": 31,
        "schedule": [{"day": "Tuesday", "time": "14:00", "room": "Room 204", "type": "Lecture"}],
        "tasks": [
            ("Normalization up to BCNF", "learning"),
            ("SQL joins and subqueries", "practiced"),
            ("Transactions and ACID", "todo"),
        ],
        "cards": [
            (
                "2NF",
                "1NF with no partial dependency of a non-key attribute on part of a composite key.",
            ),
            ("BCNF", "Every determinant is a candidate key."),
            ("Atomicity", "A transaction happens completely or not at all."),
            ("Inner join", "Returns only rows with matching keys in both tables."),
        ],
        "quiz": [
            (
                "A table in BCNF is always in…",
                ["1NF only", "3NF", "4NF", "5NF"],
                1,
                "BCNF is stricter than 3NF.",
                "Normalization",
            ),
            (
                "Which ACID property keeps data valid after a crash?",
                ["Atomicity", "Consistency", "Isolation", "Durability"],
                3,
                "Committed changes survive failures.",
                "Transactions",
            ),
            (
                "A LEFT JOIN keeps…",
                ["Only matches", "All left rows", "All right rows", "No nulls"],
                1,
                "Unmatched left rows get nulls.",
                "SQL joins",
            ),
        ],
        "missed": [1],
        "outline": [
            ("Relational model", ["Keys", "Relational algebra"]),
            ("SQL", ["SQL joins", "Subqueries"]),
            ("Normalization", ["Normalization", "Functional dependencies"]),
            ("Transactions", ["Transactions", "Concurrency control"]),
        ],
        "subtopics": {
            "Keys": ["Primary key", "Foreign key", "Candidate key"],
            "Relational algebra": ["Selection", "Projection", "Join"],
            "SQL joins": ["Inner join", "Left join", "Self join"],
            "Subqueries": ["Correlated subqueries", "EXISTS"],
            "Normalization": ["1NF", "2NF", "3NF", "BCNF"],
            "Functional dependencies": ["Closure", "Armstrong's axioms"],
            "Transactions": ["ACID", "Commit and rollback"],
            "Concurrency control": ["Locking", "Deadlocks", "Serializability"],
        },
        "history": [
            ("SQL joins", "SQL", "01111", 10),
            ("Normalization", "Normalization", "0100", 5),
            ("Keys", "Relational model", "111", 11),
        ],
        "papers": {},
        "predictions": [],
        "summary": None,
    },
    {
        "name": "Calculus and Analytical Geometry",
        "instructor": "Dr. Farah Naz",
        "credits": 3,
        "color": "bg-amber-500",
        "exam_in_days": 38,
        "schedule": [{"day": "Thursday", "time": "10:00", "room": "Room 112", "type": "Lecture"}],
        "tasks": [("Integration by parts", "learning"), ("Limits and continuity", "mastered")],
        "cards": [
            ("Integration by parts", "∫u dv = uv − ∫v du."),
            ("Chain rule", "d/dx f(g(x)) = f'(g(x)) · g'(x)."),
        ],
        "quiz": [],
        "missed": [],
        "outline": [],
        "subtopics": {},
        "history": [],
        "papers": {},
        "predictions": [],
        "summary": None,
    },
]


async def _find_user(db: AsyncSession, email: str | None, dev: str | None) -> UUID:
    if dev:
        if dev not in DEV_USERS:
            raise SystemExit(f"Unknown dev student {dev!r}; pick one of {', '.join(DEV_USERS)}.")
        return UUID(DEV_USERS[dev][0])
    row = (
        await db.execute(
            text("select id from profiles where lower(email) = lower(:e)"), {"e": email}
        )
    ).first()
    if row is None:
        raise SystemExit(f"No account with the email {email}. Sign up in the app first.")
    return row[0]


async def _insert(db: AsyncSession, sql: str, params: dict[str, Any]) -> Any:
    return (await db.execute(text(sql), params)).scalar()


async def _seed_subject(db: AsyncSession, uid: UUID, spec: dict[str, Any]) -> None:
    sid = await _insert(
        db,
        "insert into subjects (user_id, name, instructor, credits, color, exam_date, schedule) "
        "values (:u, :name, :instructor, :credits, :color, :exam, cast(:schedule as jsonb)) "
        "returning id",
        {
            "u": uid,
            "name": spec["name"],
            "instructor": spec["instructor"],
            "credits": spec["credits"],
            "color": spec["color"],
            "exam": TODAY + timedelta(days=spec["exam_in_days"]),
            "schedule": json.dumps(spec["schedule"]),
        },
    )

    for position, (title, status) in enumerate(spec["tasks"]):
        await db.execute(
            text(
                "insert into subject_tasks (subject_id, created_by, title, status, position) "
                "values (:s, :u, :t, :st, :p)"
            ),
            {"s": sid, "u": uid, "t": title, "st": status, "p": position},
        )

    # Flashcards: a deck with some cards due today and a week of review history.
    deck = await _insert(
        db,
        "insert into flashcard_decks (user_id, subject_id, title) values (:u, :s, :t) returning id",
        {"u": uid, "s": sid, "t": f"{spec['name'].split()[0]} key terms"},
    )
    for i, (term, definition) in enumerate(spec["cards"]):
        due = TODAY if i % 2 == 0 else TODAY + timedelta(days=i + 1)
        card = await _insert(
            db,
            "insert into flashcards (user_id, subject_id, deck_id, term, definition, "
            "ease_factor, interval_days, repetitions, next_review) "
            "values (:u, :s, :d, :term, :def, :ef, :iv, :rep, :due) returning id",
            {
                "u": uid,
                "s": sid,
                "d": deck,
                "term": term,
                "def": definition,
                "ef": 2.5 - 0.1 * (i % 3),
                "iv": 1 + i,
                "rep": i % 4,
                "due": due,
            },
        )
        for day in range(1, 7, 2 if i % 2 else 3):
            when = NOW - timedelta(days=day, hours=i)
            await db.execute(
                text(
                    "insert into flashcard_reviews (user_id, flashcard_id, rating, reviewed_on, "
                    "reviewed_at) values (:u, :c, :r, :on, :at)"
                ),
                {
                    "u": uid,
                    "c": card,
                    "r": ("good", "easy", "hard", "again")[(i + day) % 4],
                    "on": when.date(),
                    "at": when,
                },
            )

    # A quiz with one finished attempt; the missed questions become weak topics.
    if spec["quiz"]:
        quiz = await _insert(
            db,
            "insert into quizzes (user_id, subject_id, title, question_count) "
            "values (:u, :s, :t, :n) returning id",
            {"u": uid, "s": sid, "t": f"{spec['name']} practice", "n": len(spec["quiz"])},
        )
        question_ids = []
        for position, (question, options, correct, explanation, topic) in enumerate(spec["quiz"]):
            question_ids.append(
                await _insert(
                    db,
                    "insert into quiz_questions (quiz_id, user_id, position, question, options, "
                    "correct_index, explanation, topic) values (:q, :u, :p, :question, "
                    "cast(:options as jsonb), :c, :e, :topic) returning id",
                    {
                        "q": quiz,
                        "u": uid,
                        "p": position,
                        "question": question,
                        "options": json.dumps(options),
                        "c": correct,
                        "e": explanation,
                        "topic": topic,
                    },
                )
            )
        missed = set(spec["missed"])
        attempt = await _insert(
            db,
            "insert into quiz_attempts (quiz_id, user_id, score, total, time_taken_s, "
            "submitted_at) values (:q, :u, :score, :total, :t, :at) returning id",
            {
                "q": quiz,
                "u": uid,
                "score": len(spec["quiz"]) - len(missed),
                "total": len(spec["quiz"]),
                "t": 240,
                "at": NOW - timedelta(days=2),
            },
        )
        for position, qid in enumerate(question_ids):
            correct = spec["quiz"][position][2]
            wrong = position in missed
            await db.execute(
                text(
                    "insert into attempt_answers (attempt_id, question_id, user_id, "
                    "chosen_index, is_correct) values (:a, :q, :u, :c, :ok)"
                ),
                {
                    "a": attempt,
                    "q": qid,
                    "u": uid,
                    "c": (correct + 1) % 4 if wrong else correct,
                    "ok": not wrong,
                },
            )
            if wrong:
                await db.execute(
                    text(
                        "insert into weak_topics (user_id, subject_id, topic, origin, misses, "
                        "last_missed_at) values (:u, :s, :t, 'quiz', 2, :at)"
                    ),
                    {
                        "u": uid,
                        "s": sid,
                        "t": spec["quiz"][position][4],
                        "at": NOW - timedelta(days=2),
                    },
                )

    # What the app knows: chapter map, chapters per topic, and the history of answers.
    if spec["outline"]:
        await db.execute(
            text(
                "insert into subject_outlines (user_id, subject_id, chapters, subtopics) "
                "values (:u, :s, cast(:c as jsonb), cast(:st as jsonb))"
            ),
            {
                "u": uid,
                "s": sid,
                "c": json.dumps(
                    [{"name": name, "topics": topics} for name, topics in spec["outline"]]
                ),
                "st": json.dumps(spec["subtopics"]),
            },
        )
    for topic, chapter, pattern, days_ago in spec["history"]:
        await db.execute(
            text(
                "insert into topic_chapters (user_id, subject_id, topic, chapter) "
                "values (:u, :s, :t, :c) on conflict do nothing"
            ),
            {"u": uid, "s": sid, "t": topic, "c": chapter},
        )
        for i, mark in enumerate(pattern):
            when = NOW - timedelta(days=days_ago) + timedelta(days=i * days_ago / len(pattern))
            await db.execute(
                text(
                    "insert into topic_results (user_id, subject_id, topic, correct, origin, "
                    "created_at) values (:u, :s, :t, :ok, :o, :at)"
                ),
                {
                    "u": uid,
                    "s": sid,
                    "t": topic,
                    "ok": mark == "1",
                    "o": "exam" if i % 3 == 2 else "quiz",
                    "at": when,
                },
            )
        if pattern.endswith("0"):
            await db.execute(
                text(
                    "insert into weak_topics (user_id, subject_id, topic, origin, misses, "
                    "last_missed_at) values (:u, :s, :t, 'quiz', :m, :at) "
                    "on conflict (user_id, subject_id, topic) do nothing"
                ),
                {
                    "u": uid,
                    "s": sid,
                    "t": topic,
                    "m": pattern.count("0"),
                    "at": NOW - timedelta(hours=6),
                },
            )

    if spec["summary"]:
        title, content = spec["summary"]
        await db.execute(
            text(
                "insert into summaries (user_id, subject_id, title, content) "
                "values (:u, :s, :t, :c)"
            ),
            {"u": uid, "s": sid, "t": title, "c": content},
        )

    # Past papers with their questions, and the topics ranked from them.
    questions: list[tuple[UUID, int, str]] = []
    for year, items in spec["papers"].items():
        paper = await _insert(
            db,
            "insert into past_papers (user_id, subject_id, exam, year, filename, status, "
            "question_count) values (:u, :s, 'final', :y, :f, 'completed', :n) returning id",
            {"u": uid, "s": sid, "y": year, "f": f"final-{year}.pdf", "n": len(items)},
        )
        for number, question, marks in items:
            qid = await _insert(
                db,
                "insert into past_paper_questions (paper_id, user_id, question_number, "
                "question_text, marks) values (:p, :u, :n, :q, :m) returning id",
                {"p": paper, "u": uid, "n": number, "q": question, "m": marks},
            )
            questions.append((qid, year, question.lower()))
    papers = max(len(spec["papers"]), 1)
    for rank, (topic, confidence, words) in enumerate(spec["predictions"], start=1):
        matched = [(qid, year) for qid, year, q in questions if any(w in q for w in words)]
        if not matched:
            continue
        years = sorted({year for _, year in matched})
        await db.execute(
            text(
                "insert into exam_predictions (user_id, subject_id, rank, topic_name, "
                "confidence, frequency, years, question_ids) "
                "values (:u, :s, :r, :t, :c, :f, :y, :q)"
            ),
            {
                "u": uid,
                "s": sid,
                "r": rank,
                "t": topic,
                "c": confidence,
                "f": round(len(years) / papers, 2),
                "y": years,
                "q": [qid for qid, _ in matched],
            },
        )


async def seed(
    email: str | None, dev: str | None, factory: async_sessionmaker[AsyncSession] | None = None
) -> UUID:
    async with (factory or get_sessionmaker())() as db, db.begin():
        uid = await _find_user(db, email, dev)
        # Start clean: the account's own subjects (everything under them goes too) and reminders.
        await db.execute(text("delete from subjects where user_id = :u"), {"u": uid})
        await db.execute(text("delete from reminders where user_id = :u"), {"u": uid})
        for spec in SUBJECTS:
            await _seed_subject(db, uid, spec)
        for hours, message, name in [
            (3, "Review today's due flashcards", "Data Structures and Algorithms"),
            (26, "Practice two Dijkstra past-paper questions", "Data Structures and Algorithms"),
            (50, "Finish the normalization worksheet", "Database Systems"),
        ]:
            await db.execute(
                text(
                    "insert into reminders (user_id, subject_name, message, due_at, source) "
                    "values (:u, :n, :m, :at, 'planner')"
                ),
                {"u": uid, "n": name, "m": message, "at": NOW + timedelta(hours=hours)},
            )
    return uid


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    who = parser.add_mutually_exclusive_group(required=True)
    who.add_argument("--email", help="email of the demo account (it must exist)")
    who.add_argument("--dev", help="a local dev student: " + ", ".join(DEV_USERS))
    args = parser.parse_args()
    uid = asyncio.run(seed(args.email, args.dev))
    print(f"Demo data loaded for {uid}: {len(SUBJECTS)} subjects.")


if __name__ == "__main__":
    main()
