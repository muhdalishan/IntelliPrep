"""The weekly progress email: a short summary of the student's week, on Sunday evening.

Students turn it on in Settings. The maintenance loop calls `send_due` every few minutes; a
student gets the email once their local time is Sunday 18:00 or later and none went out in the
last six days. It goes out through Resend when that's set up, otherwise through n8n.
"""

import json
import logging
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core import email as mail
from app.core.config import get_settings
from app.db.session import service_session
from app.modules.notifications.channels import SIGNATURE_HEADER, Sender, post_json, sign

log = logging.getLogger(__name__)

SEND_HOUR = 18
BATCH = 50

_CANDIDATES = text(
    """
    select id, email, full_name, timezone from profiles
    where weekly_email and (weekly_email_sent_at is null
                            or weekly_email_sent_at < cast(:now as timestamptz) - interval '6 days')
    order by weekly_email_sent_at nulls first
    limit :batch
    for update skip locked
    """
)

_WEEK = text(
    """
    select
      (select count(*) from flashcard_reviews
        where user_id = :uid and reviewed_at >= :since) as cards,
      (select count(*) from quiz_attempts where user_id = :uid and submitted_at >= :since)
        as quizzes,
      (select round(avg(100.0 * score / nullif(total, 0))) from quiz_attempts
        where user_id = :uid and submitted_at >= :since) as quiz_average,
      (select count(*) from documents where user_id = :uid and created_at >= :since) as uploads,
      (select count(*) from reminders where user_id = :uid and status = 'pending'
        and due_at < cast(:now as timestamptz) + interval '7 days') as upcoming
    """
)


def is_due(now: datetime, timezone: str) -> bool:
    try:
        zone = ZoneInfo(timezone)
    except (ZoneInfoNotFoundError, ValueError):
        zone = ZoneInfo("Asia/Karachi")
    local = now.astimezone(zone)
    return local.weekday() == 6 and local.hour >= SEND_HOUR


def summary(name: str, week: dict) -> str:
    first = (name or "").split(" ")[0] or "there"
    lines = [f"Hi {first}, here's your week on IntelliPrep."]
    if week["cards"]:
        lines.append(f"- {week['cards']} flashcards reviewed")
    if week["quizzes"]:
        average = f", averaging {int(week['quiz_average'])}%" if week["quiz_average"] else ""
        lines.append(f"- {week['quizzes']} quizzes taken{average}")
    if week["uploads"]:
        lines.append(f"- {week['uploads']} new notes uploaded")
    if len(lines) == 1:
        lines.append("- No study logged this week. Ten minutes of flashcards is a good restart.")
    if week["upcoming"]:
        lines.append(f"Coming up: {week['upcoming']} reminders in the next 7 days.")
    lines.append("Good luck this week!")
    return "\n".join(lines)


async def send_due(
    factory: async_sessionmaker[AsyncSession],
    now: datetime | None = None,
    send: Sender = post_json,
) -> int:
    """Sends the weekly email to everyone it's due for. Returns how many went out."""
    settings = get_settings()
    if not (settings.n8n_webhook_url or mail.email_ready()):
        return 0
    now = now or datetime.now(UTC)
    sent = 0
    async with service_session(factory) as db:
        students = (await db.execute(_CANDIDATES, {"now": now, "batch": BATCH})).mappings().all()
        for student in students:
            if not is_due(now, student["timezone"]):
                continue
            week = (
                (
                    await db.execute(
                        _WEEK, {"uid": student["id"], "since": now - timedelta(days=7), "now": now}
                    )
                )
                .mappings()
                .one()
            )
            subject = "Your week on IntelliPrep"
            message = summary(student["full_name"], dict(week))
            body = json.dumps(
                {
                    "event": "weekly_summary",
                    "channel": "email",
                    "email": student["email"],
                    "subject": subject,
                    "text": message,
                }
            ).encode()
            try:
                if mail.email_ready():
                    response = await mail.send_email(student["email"], subject, message)
                else:
                    response = await send(
                        settings.n8n_webhook_url,
                        body,
                        {"Content-Type": "application/json", SIGNATURE_HEADER: sign(body)},
                    )
            except httpx.HTTPError:
                log.warning("Weekly email for %s couldn't be sent", student["id"], exc_info=True)
                continue
            if not response.is_success:
                log.warning(
                    "Weekly email for %s: service answered %s", student["id"], response.status_code
                )
                continue
            await db.execute(
                text("update profiles set weekly_email_sent_at = :now where id = :id"),
                {"now": now, "id": student["id"]},
            )
            sent += 1
    return sent
