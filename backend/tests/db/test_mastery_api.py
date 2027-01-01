"""What the app knows about a student, end to end: answers recorded by the server, weak points
targeted by the next quiz, fixed after three right in a row, chapters mapped from the notes."""

from typing import Annotated

import psycopg
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core import llm
from app.core.schemas import MultipleChoice
from app.core.security import CurrentUser, get_current_user
from app.db.session import get_sessionmaker, get_user_db, user_session
from app.main import app
from app.modules.adaptive_exam.router import _Candidates
from app.modules.mastery.router import _Assignment, _MapChapter, _MapTopic, _Outline
from app.modules.quizzes.router import Question, _QuestionSet

QUESTIONS = [
    Question(
        question="Which rotation fixes a left-right case?",
        options=["Left-right", "Single left", "None", "Single right"],
        correct_index=0,
        explanation="Rotate the child left, then the node right.",
        topic="AVL rotations",
        chapter="Balanced trees",
    ),
    Question(
        question="Open addressing resolves collisions by?",
        options=["Chaining", "Probing", "Resizing", "Sorting"],
        correct_index=1,
        explanation="It probes for another free slot.",
        topic="Collision handling",
        chapter="Hash tables",
    ),
]


@pytest.fixture
def ai(monkeypatch):
    prompts: list[str] = []

    async def fake(instructions, input, schema, max_output_tokens=6000, fast=False):
        prompts.append(input)
        if schema is _QuestionSet:
            return _QuestionSet(questions=QUESTIONS)
        if schema is _Outline:
            return _Outline(
                chapters=[
                    _MapChapter(
                        name="Balanced trees",
                        topics=[
                            _MapTopic(name="AVL rotations", subtopics=["LL", "LR", "LL", " "]),
                            _MapTopic(name="Red-black trees", subtopics=[]),
                            _MapTopic(name="avl ROTATIONS", subtopics=["duplicate"]),
                        ],
                    ),
                    _MapChapter(
                        name="Hash tables",
                        topics=[_MapTopic(name="Hash functions", subtopics=["Division method"])],
                    ),
                    _MapChapter(
                        name="Graphs",
                        topics=[
                            _MapTopic(name="BFS", subtopics=[]),
                            _MapTopic(
                                name="Shortest paths", subtopics=["Dijkstra", "Bellman-Ford"]
                            ),
                        ],
                    ),
                ],
                assignments=[
                    _Assignment(topic="Collision handling", chapter="Hash tables"),
                    _Assignment(topic="Stacks", chapter="Not a chapter"),
                ],
            )
        if schema is _Candidates:
            return _Candidates(
                questions=[
                    MultipleChoice(
                        question="BFS uses which structure?",
                        options=["Stack", "Queue", "Heap", "Set"],
                        correct_index=1,
                        explanation="Level by level.",
                        topic="BFS",
                    )
                ]
            )
        raise AssertionError(schema)

    async def fake_embed(texts):
        return [[0.1] * 1024 for _ in texts]

    monkeypatch.setattr(llm, "generate_structured", fake)
    monkeypatch.setattr(llm, "embed", fake_embed)
    return prompts


@pytest.fixture
def client(pg_uri):
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async def test_db(user: Annotated[CurrentUser, Depends(get_current_user)]):
        async with user_session(factory, user) as session:
            yield session

    app.dependency_overrides[get_user_db] = test_db
    app.dependency_overrides[get_sessionmaker] = lambda: factory
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def students(db, make_token):
    def make(name):
        uid = db.new_user(name)
        return uid, {"Authorization": f"Bearer {make_token(sub=str(uid))}"}

    return make("Alice"), make("Bob")


def right_answer(topic: str) -> int:
    return next(q.correct_index for q in QUESTIONS if q.topic == topic)


def take_quiz(client, headers, subject_id, right: set[str]):
    quiz = client.post(
        "/api/quiz/quizzes",
        json={"subject_id": subject_id, "text": "Trees and hashing.", "count": 3},
        headers=headers,
    ).json()
    answers = [
        {
            "question_id": q["id"],
            "chosen_index": right_answer(q["topic"]) if q["topic"] in right else 3,
        }
        for q in quiz["questions"]
    ]
    result = client.post(
        f"/api/quiz/quizzes/{quiz['id']}/attempts", json={"answers": answers}, headers=headers
    ).json()
    return quiz, result


def overview(client, headers, subject_id):
    body = client.get(f"/api/mastery/overview?subject_id={subject_id}", headers=headers)
    assert body.status_code == 200
    [subject] = body.json()["subjects"]
    return subject


def new_subject(client, headers) -> str:
    return client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=headers).json()[
        "id"
    ]


def test_the_app_learns_weak_points_targets_them_and_sees_them_fixed(client, students, ai):
    (_, alice), _ = students
    sid = new_subject(client, alice)

    first, result = take_quiz(client, alice, sid, right={"Collision handling"})
    assert first["focused_on"] == []  # nothing known yet
    assert result["new_weak_topics"] == ["AVL rotations"]

    known = overview(client, alice, sid)
    chapters = {c["name"]: c for c in known["chapters"]}
    assert chapters["Balanced trees"]["status"] == "weak"
    assert chapters["Hash tables"]["topics"][0]["status"] == "good"  # 1 of 1: too few for strong
    assert known["pathway"][0]["kind"] == "fix"
    assert known["pathway"][0]["topic"] == "AVL rotations"

    # The next quiz aims at the weak point and says so.
    second, _ = take_quiz(client, alice, sid, right={"AVL rotations", "Collision handling"})
    assert second["focused_on"] == ["AVL rotations"]
    assert "keeps getting these topics wrong: AVL rotations" in ai[-1]
    assert "Chapters of this course: Balanced trees; Hash tables." in ai[-1]

    # A typed topic is the student's choice: no steering.
    typed = client.post(
        "/api/quiz/quizzes",
        json={"subject_id": sid, "text": "Trees.", "focus": "Heaps", "count": 3},
        headers=alice,
    ).json()
    assert typed["focused_on"] == []

    # Two more right answers make three in a row: the weak point is fixed.
    _, third = take_quiz(client, alice, sid, right={"AVL rotations", "Collision handling"})
    assert third["fixed_topics"] == []
    _, fourth = take_quiz(client, alice, sid, right={"AVL rotations", "Collision handling"})
    assert fourth["fixed_topics"] == ["AVL rotations"]
    assert client.get(f"/api/quiz/weak-topics?subject_id={sid}", headers=alice).json() == []
    known = overview(client, alice, sid)
    assert "AVL rotations" in known["profile"]["fixed"]
    assert known["counts"]["strong"] == 2


def test_timed_exam_answers_are_recorded_by_the_server(client, students, ai):
    (_, alice), (_, bob) = students
    sid = new_subject(client, alice)
    question = client.post(
        "/api/adaptive-exam/next", json={"text": "Graphs.", "subject_id": sid}, headers=alice
    ).json()
    # Someone else can't use Alice's token to write into her record.
    stolen = client.post(
        "/api/adaptive-exam/answer",
        json={"token": question["token"], "chosen_index": 1},
        headers=bob,
    )
    assert stolen.status_code == 200
    checked = client.post(
        "/api/adaptive-exam/answer",
        json={"token": question["token"], "chosen_index": 0},
        headers=alice,
    ).json()
    assert checked["correct"] is False
    [topic] = [t for c in overview(client, alice, sid)["chapters"] for t in c["topics"]]
    assert (topic["topic"], topic["attempts"], topic["status"]) == ("BFS", 1, "weak")
    weak = client.get(f"/api/quiz/weak-topics?subject_id={sid}", headers=alice).json()
    assert [(w["topic"], w["origin"]) for w in weak] == [("BFS", "exam")]


def test_chapters_are_mapped_from_the_notes(client, students, ai):
    (_, alice), _ = students
    sid = new_subject(client, alice)
    assert client.post(f"/api/mastery/{sid}/outline", headers=alice).status_code == 422  # no notes
    take_quiz(client, alice, sid, right=set())
    client.post(
        "/api/documents",
        data={"subject_id": sid},
        files={"file": ("trees.txt", b"AVL trees rotate. Hash tables probe.", "text/plain")},
        headers=alice,
    )
    before = overview(client, alice, sid)
    assert before["has_notes"] and before["outline_stale"] and not before["has_outline"]

    mapped = client.post(f"/api/mastery/{sid}/outline", headers=alice)
    assert mapped.status_code == 200
    assert "- Collision handling" in ai[-1] and "trees.txt" in ai[-1]

    after = overview(client, alice, sid)
    assert not after["outline_stale"]
    assert [c["name"] for c in after["chapters"]] == ["Balanced trees", "Hash tables", "Graphs"]
    trees = after["chapters"][0]
    assert [(t["topic"], t["status"]) for t in trees["topics"]] == [
        ("AVL rotations", "weak"),
        ("Red-black trees", "untested"),
    ]
    assert after["chapters"][1]["topics"][0]["topic"] == "Collision handling"
    assert after["chapters"][2]["status"] == "untested"
    assert after["readiness"] == 0.0
    assert any(s["kind"] == "try" and s["chapter"] == "Graphs" for s in after["pathway"])
    # The mind map: subtopics under each topic, and the documents it was made from.
    subs = {t["topic"]: t["subtopics"] for c in after["chapters"] for t in c["topics"]}
    assert subs["AVL rotations"] == ["LL", "LR"]
    assert subs["Shortest paths"] == ["Dijkstra", "Bellman-Ford"]
    assert subs["Red-black trees"] == [] and subs["Collision handling"] == []
    assert [(d["filename"], d["in_map"]) for d in after["sources"]] == [("trees.txt", True)]
    assert after["outline_updated_at"] is not None
    assert [d["in_map"] for d in before["sources"]] == [False]


def test_results_are_private_and_written_only_by_the_server(client, students, ai, db):
    (alice_id, alice), (bob_id, bob) = students
    sid = new_subject(client, alice)
    take_quiz(client, alice, sid, right=set())
    assert client.get(f"/api/mastery/overview?subject_id={sid}", headers=bob).status_code == 404
    assert client.get("/api/mastery/overview", headers=bob).json() == {"subjects": []}
    with db.as_user(bob_id) as conn:
        assert conn.execute("select count(*) as n from topic_results").fetchone()["n"] == 0
    with pytest.raises(psycopg.errors.InsufficientPrivilege), db.as_user(alice_id) as conn:
        conn.execute(
            "insert into topic_results (user_id, subject_id, topic, correct) "
            "values (%s, %s, 'AVL rotations', true)",
            (alice_id, sid),
        )


def test_mind_maps_are_made_from_picked_notes_and_kept(client, students, ai):
    (_, alice), (_, bob) = students
    sid = new_subject(client, alice)
    for name, words in (("trees.txt", b"AVL trees rotate."), ("graphs.txt", b"BFS visits.")):
        client.post(
            "/api/documents",
            data={"subject_id": sid},
            files={"file": (name, words, "text/plain")},
            headers=alice,
        )
    ids = {s["filename"]: s["id"] for s in overview(client, alice, sid)["sources"]}
    url = f"/api/mastery/{sid}/maps"
    assert client.get(url, headers=alice).json() == []

    made = client.post(url, json={"document_ids": [ids["graphs.txt"]]}, headers=alice)
    assert made.status_code == 201
    assert made.json()["title"] == "graphs.txt"
    assert made.json()["chapters"][2]["topics"][1]["subtopics"] == ["Dijkstra", "Bellman-Ford"]
    assert "graphs.txt" in ai[-1] and "trees.txt" not in ai[-1]

    both = {"document_ids": list(ids.values()), "topic": " rotate "}
    assert client.post(url, json=both, headers=alice).json()["title"] == "rotate"
    assert "about this topic: rotate" in ai[-1] and "graphs.txt" not in ai[-1]
    # The subject's own topics are not touched.
    assert not overview(client, alice, sid)["has_outline"]

    asked = len(ai)
    unknown = {"document_ids": ["00000000-0000-0000-0000-000000000001"]}
    assert client.post(url, json=unknown, headers=alice).status_code == 422
    picked = {"document_ids": [ids["graphs.txt"]]}
    assert client.post(url, json=picked, headers=bob).status_code == 422
    assert len(ai) == asked
    assert client.get(url, headers=bob).json() == []
    first = made.json()["id"]
    assert client.delete(f"/api/mastery/maps/{first}", headers=bob).status_code == 404
    assert client.delete(f"/api/mastery/maps/{first}", headers=alice).status_code == 204
    assert [m["title"] for m in client.get(url, headers=alice).json()] == ["rotate"]
