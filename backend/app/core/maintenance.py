"""Housekeeping that runs inside the API process, beside the reminder scheduler.

Every few minutes it picks up uploads whose processing stopped (the server restarted while a
document or past paper was being read), removes deleted files from Storage, sends the weekly
progress emails that are due and ends live calls nobody is on any more. Each step is safe to run
in several processes at once: rows are locked while they change.
"""

import asyncio
import logging

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core import files
from app.modules.documents import ingestion
from app.modules.exam_guess import processing
from app.modules.live import sessions as live_sessions
from app.modules.notifications import weekly

log = logging.getLogger(__name__)

INTERVAL_SECONDS = 300


async def run_once(factory: async_sessionmaker[AsyncSession]) -> dict[str, int]:
    counts: dict[str, int] = {}
    steps = {
        "documents": ingestion.resume_stalled,
        "past_papers": processing.resume_stalled,
        "storage_trash": files.empty_trash,
        "weekly_emails": weekly.send_due,
        "live_calls": live_sessions.close_stale,
    }
    for name, step in steps.items():
        try:
            counts[name] = await step(factory)
        except Exception:
            log.exception("Maintenance step %s failed", name)
            counts[name] = 0
    return counts


async def run_forever(factory: async_sessionmaker[AsyncSession]) -> None:
    # A short wait first, so a restarting server is serving requests before it catches up.
    await asyncio.sleep(30)
    while True:
        counts = await run_once(factory)
        if any(counts.values()):
            log.info("Maintenance: %s", counts)
        await asyncio.sleep(INTERVAL_SECONDS)
