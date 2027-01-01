"""The AI gateway: embedding batches, order and errors, and what each call is billed."""

import asyncio
import json
from types import SimpleNamespace

import httpx2
import openai
import pytest
from pydantic import BaseModel

from app.core import llm, usage
from app.core.streaks import local_today
from app.core.usage import Charged


class FakeEmbeddings:
    def __init__(self, fail: bool = False):
        self.calls: list[dict] = []
        self.fail = fail

    async def create(self, model, input, dimensions):
        self.calls.append({"model": model, "count": len(input), "dimensions": dimensions})
        if self.fail:
            raise openai.APIConnectionError(request=None)
        # Return out of order: embed() must sort by index
        data = [SimpleNamespace(index=i, embedding=[float(len(t))]) for i, t in enumerate(input)]
        return SimpleNamespace(data=list(reversed(data)))


def test_embed_batches_and_keeps_order(monkeypatch) -> None:
    fake = FakeEmbeddings()
    monkeypatch.setattr(llm, "_client", lambda: SimpleNamespace(embeddings=fake))
    texts = ["x" * n for n in range(1, llm.EMBEDDING_BATCH + 6)]

    vectors = asyncio.run(llm.embed(texts))

    assert vectors == [[float(n)] for n in range(1, llm.EMBEDDING_BATCH + 6)]
    assert [c["count"] for c in fake.calls] == [llm.EMBEDDING_BATCH, 5]
    assert {c["dimensions"] for c in fake.calls} == {1024}


def test_embed_errors_become_ai_unavailable(monkeypatch) -> None:
    monkeypatch.setattr(
        llm, "_client", lambda: SimpleNamespace(embeddings=FakeEmbeddings(fail=True))
    )
    with pytest.raises(llm.AIUnavailable):
        asyncio.run(llm.embed(["hello"]))


def test_as_vector_is_pgvector_text() -> None:
    assert llm.as_vector([0.5, -1.0]) == "[0.5000000,-1.0000000]"


def billed(monkeypatch, call, **client) -> dict:
    """What a metered call is charged, by model."""
    fake = SimpleNamespace(**client)
    fake.with_options = lambda **options: fake
    monkeypatch.setattr(llm, "_client", lambda: fake)
    store = usage.MemoryUsageStore()

    async def run():
        async with usage.metered(store, "student", "documents"):
            await call()

    asyncio.run(run())
    assert {key[:3] for key in store.lines} == {("student", local_today(None), "documents")}
    return {key[3]: line for key, line in store.lines.items()}


def transcriptions(response, sent: list):
    async def create(**kwargs):
        sent.append(kwargs)
        return response

    return SimpleNamespace(transcriptions=SimpleNamespace(create=create))


def test_a_lecture_is_billed_by_its_length(monkeypatch) -> None:
    sent: list[dict] = []
    audio = transcriptions(SimpleNamespace(text=" Trees. ", duration=90.4, usage=None), sent)
    lines = billed(monkeypatch, lambda: llm.transcribe_lecture(b"x", "audio/mpeg"), audio=audio)
    assert lines == {"whisper-1": Charged(0, 9040, 1, 91)}
    assert sent[0]["response_format"] == "verbose_json"


def test_a_recording_with_no_length_is_still_billed(monkeypatch) -> None:
    audio = transcriptions(SimpleNamespace(text="Trees."), [])
    recording = b"x" * 120_000
    lines = billed(
        monkeypatch, lambda: llm.transcribe_lecture(recording, "audio/mpeg"), audio=audio
    )
    assert lines == {"whisper-1": Charged(0, 6000, 1, 60)}


def test_short_speech_is_billed_by_tokens(monkeypatch) -> None:
    report = SimpleNamespace(
        input_tokens=110,
        output_tokens=20,
        total_tokens=130,
        input_token_details=SimpleNamespace(audio_tokens=100, text_tokens=10),
    )
    audio = transcriptions(SimpleNamespace(text="Hi", usage=report), [])
    lines = billed(
        monkeypatch, lambda: llm.transcribe(b"x", "speech.webm", "audio/webm"), audio=audio
    )
    assert lines == {"gpt-4o-mini-transcribe": Charged(130, 413, 1, 0)}


def test_a_request_using_two_models_counts_once(monkeypatch) -> None:
    async def call():
        usage.record_use("text-embedding-3-small", 10, 1)
        usage.record_use("gpt-5.4-mini", 100, 200)
        usage.record_use("gpt-5.4-mini", 100, 200)

    assert billed(monkeypatch, call) == {
        "gpt-5.4-mini": Charged(200, 400, 1, 0),
        "text-embedding-3-small": Charged(10, 1, 0, 0),
    }


class Reply(BaseModel):
    reply: str


def cut_off_reply(text: str) -> dict:
    """A response that hit max_output_tokens in the middle of its JSON."""
    return {
        "id": "resp_1",
        "object": "response",
        "created_at": 0,
        "model": "gpt-5.4-mini",
        "status": "incomplete",
        "incomplete_details": {"reason": "max_output_tokens"},
        "parallel_tool_calls": True,
        "tool_choice": "auto",
        "tools": [],
        "output": [
            {
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "status": "incomplete",
                "content": [{"type": "output_text", "text": text, "annotations": []}],
            }
        ],
        "usage": {
            "input_tokens": 10,
            "output_tokens": 1000,
            "total_tokens": 1010,
            "input_tokens_details": {"cached_tokens": 0},
            "output_tokens_details": {"reasoning_tokens": 0},
        },
    }


def real_sdk(monkeypatch, content: str, kind: str) -> dict:
    """The real SDK talking to a pretend OpenAI, so its own errors are met."""
    transport = httpx2.MockTransport(
        lambda _: httpx2.Response(200, headers={"content-type": kind}, text=content)
    )
    client = openai.AsyncOpenAI(
        api_key="sk-test", http_client=httpx2.AsyncClient(transport=transport)
    )
    return {"responses": client.responses}


def test_an_answer_cut_off_by_its_limit_is_billed(monkeypatch) -> None:
    fake = real_sdk(monkeypatch, json.dumps(cut_off_reply('{"reply": "Half')), "application/json")

    async def call():
        with pytest.raises(llm.AIUnavailable, match="too long"):
            await llm.generate_structured("Be brief", "x" * 4000, Reply, max_output_tokens=1000)

    [line] = billed(monkeypatch, call, **fake).values()
    assert line.cost_micros == 1000 * 0.75 + 1000 * 4.5


@pytest.mark.parametrize("text_done", [True, False])
def test_a_streamed_answer_cut_off_by_its_limit_is_billed(monkeypatch, text_done) -> None:
    whole = cut_off_reply('{"reply": "Half')
    item = whole["output"][0]
    at = {"output_index": 0, "content_index": 0, "item_id": "msg_1", "logprobs": []}
    events = [
        {"type": "response.created", "response": whole | {"output": [], "usage": None}},
        {"type": "response.output_item.added", "output_index": 0, "item": item | {"content": []}},
        {"type": "response.content_part.added", **at, "part": item["content"][0] | {"text": ""}},
        {"type": "response.output_text.delta", **at, "delta": '{"reply": "Half'},
        {"type": "response.output_text.done", **at, "text": '{"reply": "Half'},
        {"type": "response.incomplete", "response": whole},
    ]
    if not text_done:
        del events[4]
    sse = "".join(
        f"event: {e['type']}\ndata: {json.dumps(e | {'sequence_number': n})}\n\n"
        for n, e in enumerate(events)
    )
    fake = real_sdk(monkeypatch, sse, "text/event-stream")
    pieces = []

    async def call():
        with pytest.raises(llm.AIUnavailable, match="too long"):
            async for piece in llm.stream_structured("", "x" * 40, Reply, max_output_tokens=1000):
                pieces.append(piece)

    [line] = billed(monkeypatch, call, **fake).values()
    assert pieces == ['{"reply": "Half']
    assert line.cost_micros == 4508  # 10 tokens in, 1,000 out


def test_a_cut_off_answer_about_a_picture_counts_the_picture_not_its_bytes(monkeypatch) -> None:
    fake = real_sdk(monkeypatch, json.dumps(cut_off_reply("{")), "application/json")

    async def call():
        with pytest.raises(llm.AIUnavailable):
            picture = llm.with_image("What is this?", b"0" * 1_000_000, "image/png")
            await llm.generate_structured("", picture, Reply, max_output_tokens=10)

    [line] = billed(monkeypatch, call, **fake).values()
    assert line.tokens == llm.PICTURE_TOKENS + 3 + 10
