"""Ollie's streamed replies: the reply text arrives in pieces, then the full answer."""

import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.core import background, llm, usage
from app.core.security import CurrentUser
from app.db.session import get_sessionmaker
from app.main import app
from app.modules.assistant import router as assistant
from app.modules.assistant.router import _Decision
from app.modules.assistant.streaming import FieldReader

client = TestClient(app)
BODY = {
    "message": "What is a heap?",
    "assistant_name": "Ollie",
    "now": "2026-12-05T10:00 Friday",
    "subjects": [{"id": "2", "name": "Data Structures"}],
    "current_subject_id": "2",
    "history": [],
}


def read_all(text: str, field: str = "reply", size: int = 1) -> str:
    reader = FieldReader(field)
    return "".join(reader.feed(text[i : i + size]) for i in range(0, len(text), size))


@pytest.mark.parametrize("size", [1, 2, 3, 7, 1000])
def test_reader_decodes_the_field_however_it_is_split(size):
    reply = 'Line one\nA "quoted" word, a back\\slash, café and an emoji 🎓.'
    answer = json.dumps({"reply": reply, "other": "not this", "actions": []})
    assert read_all(answer, size=size) == reply


def test_reader_ignores_the_name_used_as_a_value():
    answer = json.dumps({"other": "reply", "reply": "the real one"})
    assert read_all(answer, size=4) == "the real one"


def test_reader_stops_at_the_end_of_the_field():
    reader = FieldReader("reply")
    assert reader.feed('{"reply": "done"') == "done"
    assert reader.done and reader.feed(', "other": "more"}') == ""


@pytest.fixture
def headers(make_token):
    return {"Authorization": f"Bearer {make_token()}"}


@pytest.fixture(autouse=True)
def no_notes(monkeypatch):
    async def find(sessions, user, subject_id, message):
        return []

    monkeypatch.setattr(assistant, "find_notes", find)
    app.dependency_overrides[get_sessionmaker] = lambda: None
    yield
    app.dependency_overrides.pop(get_sessionmaker, None)


def stream_lines(response) -> list[dict]:
    return [json.loads(line) for line in response.text.splitlines() if line.strip()]


def test_stream_sends_pieces_then_the_checked_answer(monkeypatch, headers, usage_in_memory):
    decision = _Decision(
        reply="A heap is a tree where each parent is smaller than its children.",
        actions=[],
        suggestions=[],
        follow_ups=["How does heapify work?"],
    )
    raw = decision.model_dump_json()

    async def fake(instructions, input, schema, max_output_tokens=6000, fast=False):
        for i in range(0, len(raw), 5):
            usage.record_use("gpt-5.4-mini", 1, 5)
            yield raw[i : i + 5]
        yield decision

    monkeypatch.setattr(llm, "stream_structured", fake)
    response = client.post("/api/assistant/command/stream", json=BODY, headers=headers)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/x-ndjson")
    events = stream_lines(response)
    deltas = [e["text"] for e in events if e["type"] == "delta"]
    assert len(deltas) > 3 and "".join(deltas) == decision.reply
    done = events[-1]
    assert done["type"] == "done"
    assert done["result"]["reply"] == decision.reply
    assert done["result"]["follow_ups"] == ["How does heapify work?"]
    [(key, line)] = usage_in_memory.lines.items()
    assert key[2:] == ("chat", "gpt-5.4-mini")
    assert line.requests == 1 and line.cost_micros == 5 * line.tokens > 0


def test_stream_reports_ai_errors_in_the_stream(monkeypatch, headers):
    async def failing(instructions, input, schema, max_output_tokens=6000, fast=False):
        yield '{"reply": "Half'
        raise llm.AIUnavailable("The AI is busy right now. Try again in a minute.")

    monkeypatch.setattr(llm, "stream_structured", failing)
    events = stream_lines(client.post("/api/assistant/command/stream", json=BODY, headers=headers))
    assert events[0] == {"type": "delta", "text": "Half"}
    assert events[-1] == {
        "type": "error",
        "message": "The AI is busy right now. Try again in a minute.",
    }


def test_stream_respects_the_rate_limit(monkeypatch, headers):
    monkeypatch.setattr(usage.get_settings(), "ai_requests_per_minute", 1)

    async def fake(instructions, input, schema, max_output_tokens=6000, fast=False):
        yield _Decision(
            reply="ok",
            actions=[],
            suggestions=[],
            follow_ups=[],
        )

    monkeypatch.setattr(llm, "stream_structured", fake)
    assert (
        client.post("/api/assistant/command/stream", json=BODY, headers=headers).status_code == 200
    )
    second = client.post("/api/assistant/command/stream", json=BODY, headers=headers)
    assert second.status_code == 429


DECISION = _Decision(reply="A heap is a tree.", actions=[], suggestions=[], follow_ups=[])


def test_an_answer_left_half_way_is_still_paid_for(monkeypatch, usage_in_memory):
    """Its cost only comes at the end, so closing the page early would make it free."""

    async def fake(instructions, input, schema, max_output_tokens=6000, fast=False):
        yield '{"reply": "A heap'
        await asyncio.sleep(0.01)
        usage.record_use("gpt-5.4-mini", 100, 400)
        yield DECISION

    monkeypatch.setattr(llm, "stream_structured", fake)

    async def leave_early():
        response = await assistant.command_stream(
            assistant.CommandRequest(**BODY),
            CurrentUser(id="student", email="", claims={}),
            usage_in_memory,
            None,
        )
        first = await anext(response.body_iterator)
        await response.body_iterator.aclose()
        await background.drain()
        return first

    assert "A heap" in asyncio.run(leave_early())
    [line] = usage_in_memory.lines.values()
    assert (line.cost_micros, line.requests) == (400, 1)


def test_searching_the_notes_for_an_answer_is_paid_for(monkeypatch, headers, usage_in_memory):
    async def find(sessions, user, subject_id, message):
        usage.record_use("gpt-4.1-mini", 1000, 420)
        return []

    async def fake(instructions, input, schema, max_output_tokens=6000, fast=False):
        usage.record_use("gpt-5.4-mini", 100, 500)
        yield DECISION

    monkeypatch.setattr(assistant, "find_notes", find)
    monkeypatch.setattr(llm, "stream_structured", fake)
    client.post("/api/assistant/command/stream", json=BODY, headers=headers)
    charged = {key[3]: line for key, line in usage_in_memory.lines.items()}
    assert charged["gpt-4.1-mini"].cost_micros == 420
    assert sum(line.requests for line in charged.values()) == 1


def test_an_unexpected_failure_is_said_in_the_stream(monkeypatch, headers):
    async def broken(instructions, input, schema, max_output_tokens=6000, fast=False):
        raise RuntimeError("bug")
        yield

    monkeypatch.setattr(llm, "stream_structured", broken)
    events = stream_lines(client.post("/api/assistant/command/stream", json=BODY, headers=headers))
    assert events == [{"type": "error", "message": "Something went wrong. Try again."}]
