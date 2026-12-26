"""Work that continues after a request's handler returns, and how it survives on Vercel.

A normal server keeps running after it replies. Vercel may freeze the process as soon as a reply
is complete, which would strand uploads halfway through indexing. `FinishBeforeReply` therefore
holds back the end of each reply until that request's background work is done. It's only
installed on Vercel; elsewhere replies go out at once.
"""

import asyncio
from collections.abc import Coroutine
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

# Vercel stops a request after 300 seconds. Reply before that even if work is still going; what
# doesn't finish is picked up later by the maintenance job.
HOLD_SECONDS = 240

pending: set[asyncio.Task[None]] = set()


def spawn(work: Coroutine[Any, Any, None]) -> None:
    """Starts work without waiting for it, keeping a reference so it isn't garbage collected."""
    task = asyncio.get_running_loop().create_task(work)
    pending.add(task)
    task.add_done_callback(pending.discard)


async def drain() -> None:
    while pending:
        await asyncio.wait(set(pending))


class FinishBeforeReply:
    def __init__(self, app: ASGIApp, hold_seconds: float = HOLD_SECONDS) -> None:
        self.app = app
        self.hold_seconds = hold_seconds

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        held: list[Message] = []
        holding = released = False
        lock = asyncio.Lock()

        async def gated(message: Message) -> None:
            nonlocal holding
            async with lock:
                if message["type"] == "http.response.start":
                    # A reply of known length is complete once its bytes arrive, so all of it
                    # waits. A streamed one flows as usual and only its last message waits.
                    names = {name.lower() for name, _ in message.get("headers", [])}
                    holding = b"content-length" in names or message["status"] in (204, 304)
                last = message["type"] == "http.response.body" and not message.get("more_body")
                if not released and (holding or last):
                    held.append(message)
                else:
                    await send(message)

        async def run() -> None:
            try:
                await self.app(scope, receive, gated)
            finally:
                await drain()

        work = asyncio.create_task(run())
        try:
            await asyncio.wait({work}, timeout=self.hold_seconds)
            async with lock:
                released = True
                for message in held:
                    await send(message)
            await work
        finally:
            if not work.done():
                work.cancel()
