"""Documents are indexed for search and answered from with citations, only for students allowed."""

import math
import re
import zlib
from typing import Annotated

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core import llm
from app.core.security import CurrentUser, get_current_user
from app.db.session import get_sessionmaker, get_user_db, user_session
from app.main import app
from app.modules.quizzes.router import _QuestionSet
from app.modules.rag.router import NOT_IN_ANY_NOTES, NOT_IN_NOTES, _Answer

AVL = (
    "AVL trees are self-balancing binary search trees. After an insertion, a node whose balance "
    "factor leaves the range -1 to 1 is fixed with a rotation: a single rotation for the "
    "left-left and right-right cases, a double rotation for left-right and right-left."
)
HEAPS = "A binary heap is a complete tree where every parent is smaller than its children."


def fake_vector(text: str) -> list[float]:
    """Bag of words hashed into 1024 numbers: similar wording gives similar vectors."""
    vector = [0.0] * llm.EMBEDDING_DIMENSIONS
    for word in re.findall(r"[a-z]+", text.lower()):
        vector[zlib.crc32(word.encode()) % len(vector)] += 1.0
    norm = math.sqrt(sum(v * v for v in vector)) or 1.0
    return [v / norm for v in vector]


@pytest.fixture
def ai(monkeypatch):
    """Fake embeddings and a fake answer that cites source 1."""
    asked: list[str] = []

    async def fake_embed(texts):
        return [fake_vector(t) for t in texts]

    async def fake_structured(instructions, input, schema, max_output_tokens=6000):
        asked.append(input)
        return _Answer(
            answer="A rotation rebalances the tree [1].",
            in_notes=True,
            sources_used=[1],
            follow_ups=["When is a double rotation needed?", " "],
        )

    monkeypatch.setattr(llm, "embed", fake_embed)
    monkeypatch.setattr(llm, "generate_structured", fake_structured)
    return asked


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
    def headers(name):
        uid = db.new_user(name)
        return {"Authorization": f"Bearer {make_token(sub=str(uid))}"}

    return headers("Alice"), headers("Bob"), headers("Carol")


def upload(client, headers, subject_id, name, body):
    return client.post(
        "/api/documents",
        data={"subject_id": subject_id},
        files={"file": (name, body.encode(), "text/plain")},
        headers=headers,
    )


def ask(client, headers, subject_id, question):
    return client.post(
        "/api/rag/query", json={"subject_id": subject_id, "question": question}, headers=headers
    )


def test_upload_is_indexed_and_answers_cite_the_page(client, students, ai) -> None:
    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=alice).json()

    uploaded = upload(client, alice, subject["id"], "avl-notes.txt", AVL)
    assert uploaded.status_code == 202
    assert uploaded.json()["status"] == "processing"

    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    assert document["status"] == "completed" and document["chunk_count"] == 1

    answer = ask(client, alice, subject["id"], "How does an AVL tree fix its balance factor?")
    assert answer.status_code == 200
    body = answer.json()
    assert body["in_notes"] is True
    assert [(c["number"], c["filename"], c["page_start"]) for c in body["citations"]] == [
        (1, "avl-notes.txt", 1)
    ]
    assert "<notes>" in ai[0] and "avl-notes.txt" in ai[0]
    assert body["follow_ups"] == ["When is a double rotation needed?"]


def test_follow_up_questions_carry_the_conversation(client, students, ai) -> None:
    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=alice).json()
    upload(client, alice, subject["id"], "avl-notes.txt", AVL)

    history = [{"question": "How do AVL trees stay balanced?", "answer": "With rotations [1]."}]
    response = client.post(
        "/api/rag/query",
        json={
            "subject_id": subject["id"],
            "question": "Which rotation for left-right?",
            "history": history,
        },
        headers=alice,
    )
    assert response.json()["in_notes"] is True
    assert "Earlier question: How do AVL trees stay balanced?" in ai[0]
    assert "Earlier answer: With rotations [1]." in ai[0]


def test_asking_across_every_subject_names_the_subject(client, students, ai) -> None:
    alice, bob, _ = students
    dsa = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=alice).json()
    os_ = client.post("/api/workspace/subjects", json={"name": "OS"}, headers=alice).json()
    upload(client, alice, dsa["id"], "heaps.txt", HEAPS)
    upload(client, alice, os_["id"], "paging.txt", "Paging maps virtual pages to physical frames.")

    response = client.post(
        "/api/rag/query", json={"question": "What is a binary heap?"}, headers=alice
    )
    body = response.json()
    assert body["in_notes"] is True
    [citation] = body["citations"]
    assert (citation["filename"], citation["subject_name"]) == ("heaps.txt", "DSA")
    assert "DSA: heaps.txt" in ai[0]

    # Someone else's notes are never searched.
    other = client.post("/api/rag/query", json={"question": "What is a binary heap?"}, headers=bob)
    assert other.json() == {
        "answer": NOT_IN_ANY_NOTES,
        "in_notes": False,
        "citations": [],
        "follow_ups": [],
    }


def test_a_typed_topic_is_taught_from_the_subjects_notes(client, students, monkeypatch) -> None:
    alice, bob, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=alice).json()
    prompts: list[str] = []

    async def fake_embed(texts):
        return [fake_vector(t) for t in texts]

    async def fake_structured(instructions, input, schema, max_output_tokens=6000):
        prompts.append(input)
        return _QuestionSet(
            questions=[
                {
                    "question": "What is true of a binary heap?",
                    "options": [
                        "Parents are smaller",
                        "It is sorted",
                        "It is a list",
                        "It has no root",
                    ],
                    "correct_index": 0,
                    "explanation": "Every parent is smaller than its children.",
                    "topic": "Heaps",
                }
            ]
        )

    monkeypatch.setattr(llm, "embed", fake_embed)
    monkeypatch.setattr(llm, "generate_structured", fake_structured)
    upload(client, alice, subject["id"], "heaps.txt", HEAPS)

    body = {"focus": "binary heap", "subject_id": subject["id"], "count": 3}
    response = client.post("/api/quiz/generate", json=body, headers=alice)
    assert response.status_code == 200
    assert [s["filename"] for s in response.json()["sources"]] == ["heaps.txt"]
    assert "<notes>" in prompts[0] and "every parent is smaller" in prompts[0]

    # Without access to the subject, the topic is taught on its own, as before.
    response = client.post("/api/quiz/generate", json=body, headers=bob)
    assert response.status_code == 200 and response.json()["sources"] == []
    assert "<notes>" not in prompts[1] and "Topic: binary heap" in prompts[1]


def test_question_with_no_matching_notes_skips_the_ai(client, students, ai) -> None:
    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "Empty"}, headers=alice).json()
    body = ask(client, alice, subject["id"], "What is a red-black tree?").json()
    assert body == {"answer": NOT_IN_NOTES, "in_notes": False, "citations": [], "follow_ups": []}
    assert ai == []


def test_only_owner_and_group_members_can_search(client, students, ai) -> None:
    alice, bob, carol = students
    subject = client.post("/api/workspace/subjects", json={"name": "DS"}, headers=alice).json()
    upload(client, alice, subject["id"], "heaps.txt", HEAPS)

    assert ask(client, alice, subject["id"], "What is a binary heap?").json()["in_notes"]
    assert ask(client, bob, subject["id"], "What is a binary heap?").status_code == 404

    group = client.post("/api/groups", json={"name": "DS crew"}, headers=alice).json()
    client.post("/api/groups/join", json={"invite_code": group["invite_code"]}, headers=bob)
    client.post(
        f"/api/groups/{group['id']}/subjects", json={"subject_id": subject["id"]}, headers=alice
    )
    shared = ask(client, bob, subject["id"], "What is a binary heap?").json()
    assert shared["citations"][0]["filename"] == "heaps.txt"

    assert ask(client, carol, subject["id"], "What is a binary heap?").status_code == 404
    assert client.get(f"/api/documents?subject_id={subject['id']}", headers=carol).json() == []
    # Only the owner can add documents to a subject
    assert upload(client, bob, subject["id"], "bob.txt", HEAPS).status_code == 403


def test_failed_indexing_is_reported_and_delete_removes_chunks(
    client, students, monkeypatch, db
) -> None:
    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "OS"}, headers=alice).json()

    async def broken_embed(texts):
        raise llm.AIUnavailable("The AI service didn't respond. Try again.")

    monkeypatch.setattr(llm, "embed", broken_embed)
    upload(client, alice, subject["id"], "os.txt", "Paging maps virtual pages to frames.")
    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    assert document["status"] == "failed"
    assert document["failure_reason"] == "The AI service didn't respond. Try again."

    assert client.delete(f"/api/documents/{document['id']}", headers=alice).status_code == 204
    assert client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json() == []


def test_a_documents_text_can_be_read_back_only_by_its_owner(client, students, ai) -> None:
    alice, bob, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=alice).json()
    document = upload(client, alice, subject["id"], "avl-notes.txt", AVL).json()
    path = f"/api/documents/{document['id']}/text"
    assert AVL in client.get(path, headers=alice).json()["text"]
    assert client.get(path, headers=bob).status_code == 404


def test_unsupported_files_are_rejected(client, students, ai) -> None:
    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "Art"}, headers=alice).json()
    response = client.post(
        "/api/documents",
        data={"subject_id": subject["id"]},
        files={"file": ("photo.png", b"\x89PNG\r\n", "image/png")},
        headers=alice,
    )
    assert response.status_code == 415


def test_a_slide_deck_is_cited_by_slide(client, students, ai) -> None:
    from tests.test_slides_and_audio import make_pptx

    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=alice).json()
    deck = make_pptx([["Week 6"], [AVL]])
    uploaded = client.post(
        "/api/documents",
        data={"subject_id": subject["id"]},
        files={"file": ("week6.pptx", deck, "application/octet-stream")},
        headers=alice,
    )
    assert uploaded.status_code == 202 and uploaded.json()["format"] == "pptx"
    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    assert document["status"] == "completed" and document["page_count"] == 2

    body = ask(client, alice, subject["id"], "How does an AVL tree fix its balance factor?").json()
    assert body["citations"][0]["filename"] == "week6.pptx"
    assert body["citations"][0]["page_end"] == 2  # short slides share one passage


def test_a_lecture_recording_is_transcribed_then_searchable(
    client, students, ai, monkeypatch
) -> None:
    calls: list[str] = []

    async def fake_transcribe(audio, mime_type):
        calls.append(mime_type)
        return AVL

    monkeypatch.setattr(llm, "transcribe_lecture", fake_transcribe)
    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=alice).json()
    uploaded = client.post(
        "/api/documents",
        data={"subject_id": subject["id"]},
        files={"file": ("lecture.mp3", b"ID3\x04" + b"\x00" * 64, "audio/mpeg")},
        headers=alice,
    )
    assert uploaded.status_code == 202 and uploaded.json()["format"] == "audio"
    assert uploaded.json()["transcript"] == AVL
    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    assert document["status"] == "completed" and document["page_count"] == 1

    body = ask(client, alice, subject["id"], "How does an AVL tree fix its balance factor?").json()
    assert body["citations"][0]["filename"] == "lecture.mp3"
    assert calls == ["audio/mpeg"]  # transcribed once, not again by the indexing job


def test_a_silent_recording_is_refused(client, students, ai, monkeypatch) -> None:
    async def silence(audio, mime_type):
        return ""

    monkeypatch.setattr(llm, "transcribe_lecture", silence)
    alice, _, _ = students
    subject = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=alice).json()
    response = client.post(
        "/api/documents",
        data={"subject_id": subject["id"]},
        files={"file": ("quiet.wav", b"RIFF\x00\x00\x00\x00WAVE" + b"\x00" * 64, "audio/wav")},
        headers=alice,
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "No speech could be heard in this recording."
    assert client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json() == []


def _picture(size=(900, 600), kind="PNG") -> bytes:
    from io import BytesIO

    from PIL import Image

    out = BytesIO()
    Image.new("RGB", size, "white").save(out, format=kind)
    return out.getvalue()


def _add_picture(client, headers, data: bytes, name="board.png"):
    subject = client.post("/api/workspace/subjects", json={"name": "DSA"}, headers=headers).json()
    return subject, client.post(
        "/api/documents",
        data={"subject_id": subject["id"]},
        files={"file": (name, data, "image/png")},
        headers=headers,
    )


def test_a_picture_is_read_once_then_searchable(client, students, ai, monkeypatch) -> None:
    sent: list = []

    async def fake_text(instructions, input, max_output_tokens=4000):
        sent.append(instructions)
        return AVL

    monkeypatch.setattr(llm, "generate_text", fake_text)
    alice, bob, _ = students
    picture = _picture()
    subject, uploaded = _add_picture(client, alice, picture)
    assert uploaded.status_code == 202 and uploaded.json()["format"] == "image"
    assert uploaded.json()["transcript"] == AVL
    assert len(sent) == 1 and "picture" in sent[0]  # not read again by the indexing job

    [document] = client.get(f"/api/documents?subject_id={subject['id']}", headers=alice).json()
    assert document["status"] == "completed" and document["chunk_count"] >= 1
    original = client.get(f"/api/documents/{document['id']}/file", headers=alice)
    assert original.headers["content-type"] == "image/png" and original.content == picture
    assert client.get(f"/api/documents/{document['id']}/file", headers=bob).status_code == 404
    body = ask(client, alice, subject["id"], "How does an AVL tree fix its balance factor?").json()
    assert body["citations"][0]["filename"] == "board.png"


def test_a_picture_with_nothing_in_it_is_refused(client, students, ai, monkeypatch) -> None:
    async def blank(instructions, input, max_output_tokens=4000):
        return "[blank page]"

    monkeypatch.setattr(llm, "generate_text", blank)
    _, refused = _add_picture(client, students[0], _picture())
    assert refused.status_code == 422 and "sharper" in refused.json()["detail"]


def test_a_broken_picture_is_refused_before_any_ai(client, students, ai, monkeypatch) -> None:
    async def never(*args, **kwargs):
        raise AssertionError("no AI for a broken picture")

    monkeypatch.setattr(llm, "generate_text", never)
    _, refused = _add_picture(client, students[0], b"\x89PNG\r\n\x1a\n" + b"broken" * 20)
    assert refused.status_code == 422 and "couldn't be opened" in refused.json()["detail"]
