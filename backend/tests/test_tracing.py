"""Langfuse tracing: off without keys, private by default, never breaks an AI call."""

import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace

import httpx

from app.core import tracing
from app.core.config import get_settings


def _settings(monkeypatch, **values):
    settings = get_settings()
    for key, value in values.items():
        monkeypatch.setattr(settings, key, value)
    return settings


def test_off_without_keys(monkeypatch):
    _settings(monkeypatch, langfuse_public_key="", langfuse_secret_key="")
    sent = []
    monkeypatch.setattr(tracing, "_send", lambda payload: sent.append(payload))
    tracing.record("QuestionSet", "gpt-5.4-mini", datetime.now(UTC))
    assert not tracing.enabled() and sent == []


def test_batch_keeps_student_material_out_by_default(monkeypatch):
    _settings(monkeypatch, langfuse_log_content=False)
    usage = SimpleNamespace(input_tokens=120, output_tokens=30, total_tokens=150)
    started = datetime(2026, 12, 5, 10, 0, tzinfo=UTC)
    payload = tracing.batch(
        "QuestionSet",
        "gpt-5.4-mini",
        started,
        started,
        usage=usage,
        input="<notes>private lecture</notes>",
        output="answer",
    )
    trace, generation = payload["batch"]
    assert trace["type"] == "trace-create" and generation["type"] == "generation-create"
    body = generation["body"]
    assert body["traceId"] == trace["body"]["id"]
    assert body["name"] == "QuestionSet" and body["model"] == "gpt-5.4-mini"
    assert body["usage"] == {"input": 120, "output": 30, "total": 150, "unit": "TOKENS"}
    assert body["startTime"] == "2026-12-05T10:00:00Z"
    assert "input" not in body and "output" not in body
    assert "private lecture" not in repr(payload)


def test_content_and_errors_when_asked(monkeypatch):
    _settings(monkeypatch, langfuse_log_content=True)
    now = datetime.now(UTC)
    body = tracing.batch("text", "m", now, now, error="rate limited", input="x" * 9000)["batch"][1][
        "body"
    ]
    assert body["level"] == "ERROR" and body["statusMessage"] == "rate limited"
    assert len(body["input"]) == tracing.MAX_CONTENT_CHARS + 1


def test_sends_in_background_and_survives_an_outage(monkeypatch):
    _settings(monkeypatch, langfuse_public_key="pk", langfuse_secret_key="sk")  # noqa: S106
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.url.path, request.headers["authorization"]))
        return httpx.Response(503)

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        tracing.httpx,
        "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw),
    )

    async def run():
        tracing.record("Outline", "gpt-5.4-mini", datetime.now(UTC))
        await asyncio.gather(*tracing._pending)

    asyncio.run(run())  # a 503 from Langfuse is only logged
    assert seen and seen[0][0] == "/api/public/ingestion"
    assert seen[0][1].startswith("Basic ")
