"""Starting and hanging up calls on OpenAI's Realtime API.

The browser sends its WebRTC offer here and gets the answer back, so sound flows straight between
it and OpenAI while the API key stays on the server.
"""

import hashlib
import logging
import re
from dataclasses import dataclass
from typing import TYPE_CHECKING

import openai

from app.core import llm

if TYPE_CHECKING:
    from openai.types.realtime import RealtimeSessionCreateRequestParam

log = logging.getLogger(__name__)

CALL_ID = re.compile(r"[A-Za-z0-9_-]+")


@dataclass(frozen=True)
class Call:
    id: str
    sdp: str


async def start(user_id: str, sdp: str, session: "RealtimeSessionCreateRequestParam") -> Call:
    # No retries: a repeat could leave a second call running that nobody can hang up.
    client = llm._client().with_options(timeout=20, max_retries=0)
    # Lets OpenAI act on one student's abuse instead of the whole account, without naming them.
    safety_id = hashlib.sha256(user_id.encode()).hexdigest()
    try:
        answer = await client.realtime.calls.create(
            sdp=sdp, session=session, extra_headers={"OpenAI-Safety-Identifier": safety_id}
        )
    except openai.APIError as exc:
        log.warning("OpenAI refused a live call: %s", exc)
        raise llm.AIUnavailable("Ollie couldn't start the call. Try again.") from exc
    call_id = answer.response.headers.get("location", "").rstrip("/").rsplit("/", 1)[-1]
    if not CALL_ID.fullmatch(call_id):
        log.error("OpenAI started a live call without saying its id")
        raise llm.AIUnavailable("Ollie couldn't start the call. Try again.")
    return Call(call_id, answer.text)


async def hang_up(call_id: str) -> bool:
    """True when the call is over, including when it already was."""
    try:
        client = llm._client().with_options(timeout=5, max_retries=1)
        await client.realtime.calls.hangup(call_id)
    except openai.NotFoundError:
        return True
    except (openai.APIError, llm.AIUnavailable) as exc:
        log.warning("Couldn't hang up live call %s, will try again: %s", call_id, exc)
        return False
    return True
