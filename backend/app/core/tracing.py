"""AI call tracing on Langfuse (langfuse.com): every AI call with its model, speed and tokens.

Off unless LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set. Each call is sent in the
background to Langfuse's public ingestion API, so tracing never slows a request down and a
Langfuse outage never breaks one.

Student material stays private by default: only the feature name, model, timing, token counts
and errors are sent. LANGFUSE_LOG_CONTENT=true also sends the prompts and answers (for debugging
with test data only).
"""

import asyncio
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx

from app.core.config import get_settings

log = logging.getLogger(__name__)

MAX_CONTENT_CHARS = 4_000
_pending: set[asyncio.Task[None]] = set()


def enabled() -> bool:
    settings = get_settings()
    return bool(settings.langfuse_public_key and settings.langfuse_secret_key)


def _clip(value: Any) -> Any:
    text = value if isinstance(value, str) else repr(value)
    return text if len(text) <= MAX_CONTENT_CHARS else text[:MAX_CONTENT_CHARS] + "…"


def _now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def batch(
    name: str,
    model: str,
    started: datetime,
    ended: datetime,
    usage: Any = None,
    error: str | None = None,
    input: Any = None,
    output: Any = None,
) -> dict[str, Any]:
    """One trace with one generation, in Langfuse's ingestion format."""
    trace_id = str(uuid.uuid4())
    generation: dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "traceId": trace_id,
        "name": name,
        "model": model,
        "startTime": started.isoformat().replace("+00:00", "Z"),
        "endTime": ended.isoformat().replace("+00:00", "Z"),
        "level": "ERROR" if error else "DEFAULT",
    }
    if error:
        generation["statusMessage"] = error[:500]
    if usage is not None:
        prompt = getattr(usage, "input_tokens", None) or getattr(usage, "prompt_tokens", None)
        completion = getattr(usage, "output_tokens", None)
        total = getattr(usage, "total_tokens", None)
        generation["usage"] = {
            "input": prompt or 0,
            "output": completion or 0,
            "total": total or (prompt or 0) + (completion or 0),
            "unit": "TOKENS",
        }
    if get_settings().langfuse_log_content:
        generation["input"] = _clip(input)
        generation["output"] = _clip(output)
    return {
        "batch": [
            {
                "id": str(uuid.uuid4()),
                "timestamp": _now(),
                "type": "trace-create",
                "body": {"id": trace_id, "name": name, "tags": ["intelliprep"]},
            },
            {
                "id": str(uuid.uuid4()),
                "timestamp": _now(),
                "type": "generation-create",
                "body": generation,
            },
        ]
    }


async def _send(payload: dict[str, Any]) -> None:
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.post(
                f"{settings.langfuse_host.rstrip('/')}/api/public/ingestion",
                json=payload,
                auth=(settings.langfuse_public_key, settings.langfuse_secret_key),
            )
        if response.status_code >= 400:
            log.warning(
                "Langfuse refused a trace: %s %s", response.status_code, response.text[:200]
            )
    except httpx.HTTPError as exc:
        log.warning("Couldn't reach Langfuse: %s", exc)


def record(name: str, model: str, started: datetime, **details: Any) -> None:
    """Sends one AI call to Langfuse in the background (does nothing when tracing is off)."""
    if not enabled():
        return
    payload = batch(name, model, started, datetime.now(UTC), **details)
    try:
        task = asyncio.get_running_loop().create_task(_send(payload))
    except RuntimeError:  # no event loop (a script): skip rather than block
        return
    _pending.add(task)
    task.add_done_callback(_pending.discard)
