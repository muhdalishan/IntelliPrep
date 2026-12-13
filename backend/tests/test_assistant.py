import pytest
from fastapi.testclient import TestClient

from app.core import llm
from app.db.session import get_sessionmaker
from app.main import app
from app.modules.assistant import router as assistant
from app.modules.assistant.router import Action, Suggestion, _Decision
from app.modules.rag.search import Passage

client = TestClient(app)
SUBJECTS = [{"id": "2", "name": "Data Structures"}, {"id": "3", "name": "Calculus II"}]
NOTES: list[Passage] = []


@pytest.fixture(autouse=True)
def notes(monkeypatch):
    """No database here: the notes search is replaced by whatever a test puts in NOTES."""
    searched: list[dict] = []

    async def find(sessions, user, subject_id, message):
        searched.append({"subject_id": subject_id, "message": message})
        return list(NOTES)

    monkeypatch.setattr(assistant, "find_notes", find)
    app.dependency_overrides[get_sessionmaker] = lambda: None
    NOTES.clear()
    yield searched
    app.dependency_overrides.pop(get_sessionmaker, None)


@pytest.fixture
def headers(make_token):
    return {"Authorization": f"Bearer {make_token()}"}


@pytest.fixture
def decide(monkeypatch):
    calls: list[dict] = []

    def _set(decision: _Decision):
        async def fake(instructions, input, schema, max_output_tokens=6000, fast=False):
            calls.append({"instructions": instructions, "input": input, "fast": fast})
            return decision

        monkeypatch.setattr(llm, "generate_structured", fake)
        return calls

    return _set


def decision(reply: str, actions=(), **extra) -> _Decision:
    base = dict(speech=reply, suggestions=[], follow_ups=[], end_conversation=False)
    return _Decision(reply=reply, actions=list(actions), **(base | extra))


def action(**fields) -> Action:
    base = dict(subject_id=None, title=None, content=None, due=None, section=None)
    return Action(**(base | fields))


def send(headers, message="hey", **extra):
    body = {"message": message, "now": "2026-11-02T21:15 Mon", "subjects": SUBJECTS, **extra}
    return client.post("/api/assistant/command", json=body, headers=headers)


def test_passes_context_and_name_to_the_model(decide, headers) -> None:
    calls = decide(decision("Hi!", actions=[]))
    response = send(headers, "what can you do", assistant_name="Nova", current_subject_id="2")
    assert response.status_code == 200
    assert "You are Nova" in calls[0]["instructions"]
    assert "Current local time: 2026-11-02T21:15 Mon" in calls[0]["input"]
    assert "Current subject: Data Structures (id 2)" in calls[0]["input"]
    assert "id 3: Calculus II" in calls[0]["input"]


def test_keeps_valid_actions_and_normalises_reminder_time(decide, headers) -> None:
    decide(
        decision(
            reply="Done.",
            actions=[
                action(type="set_reminder", title="Revise hashing", due="2026-11-03T09:00:00"),
                action(type="add_task", subject_id="2", title="Practise AVL rotations"),
                action(type="add_note", subject_id="3", title="Taylor", content="e^x = sum x^n/n!"),
                action(type="open_section", subject_id="2", section="flashcards"),
            ],
        )
    )
    body = send(headers, "please set all of these up").json()
    assert body["skipped"] == []
    assert [a["type"] for a in body["actions"]] == [
        "set_reminder",
        "add_task",
        "add_note",
        "open_section",
    ]
    assert body["actions"][0]["due"] == "2026-11-03T09:00"


@pytest.mark.parametrize(
    ("bad", "message"),
    [
        (action(type="set_reminder", title="x", due="tomorrow-ish"), "no clear time"),
        (action(type="set_reminder", title="x", due="2026-11-01T09:00"), "in the past"),
        (action(type="add_task", subject_id="99", title="x"), "which subject"),
        (action(type="add_note", subject_id="2", title=" "), "had no text"),
    ],
)
def test_drops_actions_it_cannot_carry_out(decide, headers, bad, message) -> None:
    decide(decision("Done.", actions=[bad]))
    body = send(headers, "save this for me").json()
    assert body["actions"] == []
    assert message in body["skipped"][0]


def test_rejects_empty_message(headers) -> None:
    assert send(headers, "").status_code == 422


def test_typed_and_spoken_messages_are_told_apart(decide, headers) -> None:
    calls = decide(decision("A stack is LIFO.", speech="A stack is last in, first out."))
    typed = send(headers, "explain stacks").json()
    send(headers, "explain stacks", voice=True)
    assert "typed this" in calls[0]["instructions"] and "TALKING" not in calls[0]["instructions"]
    assert "TALKING" in calls[1]["instructions"]
    assert (calls[0]["fast"], calls[1]["fast"]) == (False, True)  # the quick model when spoken
    assert typed["reply"] == "A stack is LIFO."
    assert typed["speech"] == "A stack is last in, first out."


def test_suggestions_are_checked_and_never_repeat_actions(decide, headers) -> None:
    exam = action(type="set_exam_date", subject_id="2", title="DSA exam", due="2026-12-12")
    remind = action(type="set_reminder", subject_id="2", title="Revise DSA", due="2026-12-11T20:00")
    past = action(type="set_reminder", title="Too late", due="2026-10-01T09:00")
    decide(
        decision(
            "Good luck!",
            actions=[remind],
            suggestions=[
                Suggestion(action=exam, reason="You said your exam is on 12 Dec"),
                Suggestion(action=remind, reason="duplicate of an action"),
                Suggestion(action=past, reason="in the past"),
            ],
            follow_ups=["What should I revise first?", " ", "x", "y"],
        )
    )
    body = send(headers, "my DSA exam is on 12 Dec, remind me the night before").json()
    assert [a["type"] for a in body["actions"]] == ["set_reminder"]
    assert body["suggestions"] == [
        {
            "action": exam.model_dump() | {"due": "2026-12-12"},
            "reason": "You said your exam is on 12 Dec",
        }
    ]
    assert body["follow_ups"] == ["What should I revise first?", "x", "y"]


def test_exam_dates_need_a_date_and_a_subject(decide, headers) -> None:
    decide(
        decision(
            "Saved.",
            actions=[
                action(type="set_exam_date", subject_id="2", due="next friday"),
                action(type="set_exam_date", due="2026-12-12"),
                action(type="set_exam_date", subject_id="3", due="2026-12-20T00:00"),
            ],
        )
    )
    body = send(headers, "set my exam dates").json()
    assert [(a["subject_id"], a["due"]) for a in body["actions"]] == [("3", "2026-12-20")]
    assert len(body["skipped"]) == 2


def test_the_current_subject_fills_in_and_notes_can_be_personal(decide, headers) -> None:
    decide(
        decision(
            "Done.",
            actions=[
                action(type="add_task", title="Practise heaps"),
                action(type="add_note", title="Big-O", content="- O(log n) for heap insert"),
            ],
        )
    )
    in_subject = send(headers, "add it", current_subject_id="2").json()
    assert [a["subject_id"] for a in in_subject["actions"]] == ["2", "2"]
    on_dashboard = send(headers, "add it").json()
    assert [a["type"] for a in on_dashboard["actions"]] == ["add_note"]  # task needs a subject
    assert on_dashboard["actions"][0]["subject_id"] is None


def test_goodbye_ends_the_conversation(decide, headers) -> None:
    decide(decision("Bye! Good luck.", end_conversation=True))
    assert send(headers, "thanks, that's all", voice=True).json()["end_conversation"] is True


def test_answers_use_the_students_notes_and_return_sources(decide, headers, notes) -> None:
    from uuid import uuid4

    subject = str(uuid4())
    doc = uuid4()
    NOTES.extend(
        [
            Passage(
                uuid4(), doc, "Lecture 4.pdf", "A heap keeps its smallest key on top.", 12, 12, 0.03
            ),
            Passage(uuid4(), doc, "Lecture 4.pdf", "Insert sifts the new key up.", 12, 12, 0.03),
        ]
    )
    calls = decide(
        decision("A heap keeps the smallest key on top (Lecture 4.pdf, p. 12).", actions=[])
    )
    body = send(
        headers,
        "what is a heap",
        subjects=[{"id": subject, "name": "Data Structures"}],
        current_subject_id=subject,
    ).json()
    assert str(notes[0]["subject_id"]) == subject
    assert "(Lecture 4.pdf, p. 12)\nA heap keeps its smallest key on top." in calls[0]["input"]
    # Two passages from the same page are one source, with the sentence the reply came from.
    assert body["sources"] == [
        {
            "document_id": str(doc),
            "filename": "Lecture 4.pdf",
            "page_start": 12,
            "page_end": 12,
            "quote": "A heap keeps its smallest key on top.",
        }
    ]


def test_browser_only_subjects_search_nothing_by_id(decide, headers, notes) -> None:
    decide(decision("Hi", actions=[]))
    body = send(headers, "hello", current_subject_id="2").json()
    assert notes[0]["subject_id"] is None
    assert body["sources"] == []


def test_a_passing_remark_changes_nothing_by_itself(decide, headers) -> None:
    exam = action(type="set_exam_date", subject_id="2", due="2026-12-15")
    decide(decision("Good luck! Here is how to revise.", actions=[exam]))
    body = send(headers, "ugh my final is on 15 december").json()
    assert body["actions"] == []
    assert body["suggestions"] == [{"action": exam.model_dump(), "reason": "You mentioned this"}]
    # Asked plainly, the same thing is done straight away.
    body = send(headers, "set my exam date to 15 december").json()
    assert [a["type"] for a in body["actions"]] == ["set_exam_date"]
