"""A private calendar feed: exam dates, weekly classes and reminders in the student's own calendar.

The feed is a standard iCalendar (.ics) link that Google Calendar, Apple Calendar and Outlook
subscribe to ("From URL"); no Google API key or sign-in is involved. Calendar apps can't send a
sign-in header, so the link itself carries a long random token. Students can replace it (the old
link stops working) or turn it off. Google refreshes subscribed calendars every few hours.
"""

import re
import secrets
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import Sessions, UserDb, service_session

router = APIRouter(prefix="/calendar", tags=["calendar"])

DAYS = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}
ICS_DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]
CLASS_MINUTES = 60
REMINDER_MINUTES = 15
TOKEN = re.compile(r"^[A-Za-z0-9_-]{20,80}$")


class CalendarLink(BaseModel):
    url: str | None
    """The feed (https). Paste into any calendar app's "subscribe from URL"."""
    google_url: str | None
    """Opens Google Calendar with the subscription ready to add."""


# Building the feed -------------------------------------------------------------------------------


def _escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _fold(line: str) -> str:
    """Lines are at most 75 octets; longer ones continue on a line that starts with a space."""
    data = line.encode()
    if len(data) <= 75:
        return line
    parts, current = [], b""
    for char in line:
        encoded = char.encode()
        if len(current) + len(encoded) > (75 if not parts else 74):
            parts.append(current.decode())
            current = b""
        current += encoded
    parts.append(current.decode())
    return "\r\n ".join(parts)


def _stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def parse_class_time(label: str) -> tuple[int, int] | None:
    """'10:00 AM', '14:30', '9am' -> (hour, minute); anything else -> None."""
    match = re.match(r"^\s*(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?", label.strip().lower())
    if not match:
        return None
    hour, minute = int(match.group(1)), int(match.group(2) or 0)
    meridiem = (match.group(3) or "").replace(".", "")
    if meridiem == "pm" and hour < 12:
        hour += 12
    if meridiem == "am" and hour == 12:
        hour = 0
    if hour > 23 or minute > 59:
        return None
    return hour, minute


def build_feed(
    name: str,
    zone: str,
    subjects: list[dict],
    reminders: list[dict],
    today: date,
) -> str:
    now = datetime.now(UTC)
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//IntelliPrep AI//Study calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_escape(f'IntelliPrep · {name}' if name else 'IntelliPrep')}",
        f"X-WR-TIMEZONE:{zone}",
        "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
        "X-PUBLISHED-TTL:PT6H",
    ]

    def event(uid: str, fields: list[str]) -> None:
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:{uid}@intelliprep",
                f"DTSTAMP:{_stamp(now)}",
                *fields,
                "END:VEVENT",
            ]
        )

    for subject in subjects:
        sid = subject["id"]
        if subject["exam_date"]:
            exam: date = subject["exam_date"]
            event(
                f"exam-{sid}",
                [
                    f"DTSTART;VALUE=DATE:{exam:%Y%m%d}",
                    f"DTEND;VALUE=DATE:{exam + timedelta(days=1):%Y%m%d}",
                    f"SUMMARY:{_escape('Exam: ' + subject['name'])}",
                    "BEGIN:VALARM",
                    "ACTION:DISPLAY",
                    f"DESCRIPTION:{_escape(subject['name'] + ' exam tomorrow')}",
                    "TRIGGER:-PT12H",
                    "END:VALARM",
                ],
            )
        for index, slot in enumerate(subject["schedule"] or []):
            day = DAYS.get(str(slot.get("day", ""))[:3].lower())
            at = parse_class_time(str(slot.get("time", "")))
            if day is None or at is None:
                continue
            first = today + timedelta(days=(day - today.weekday()) % 7)
            starts = datetime(first.year, first.month, first.day, at[0], at[1])
            ends = starts + timedelta(minutes=CLASS_MINUTES)
            kind = slot.get("type") or "Class"
            fields = [
                f"DTSTART;TZID={zone}:{starts:%Y%m%dT%H%M%S}",
                f"DTEND;TZID={zone}:{ends:%Y%m%dT%H%M%S}",
                f"RRULE:FREQ=WEEKLY;BYDAY={ICS_DAYS[day]}",
                f"SUMMARY:{_escape(subject['name'] + ' · ' + kind)}",
            ]
            if slot.get("room"):
                fields.append(f"LOCATION:{_escape(str(slot['room']))}")
            event(f"class-{sid}-{index}", fields)

    for reminder in reminders:
        due: datetime = reminder["due_at"]
        title = reminder["message"]
        if reminder.get("subject_name"):
            title = f"{reminder['subject_name']}: {title}"
        event(
            f"reminder-{reminder['id']}",
            [
                f"DTSTART:{_stamp(due)}",
                f"DTEND:{_stamp(due + timedelta(minutes=REMINDER_MINUTES))}",
                f"SUMMARY:{_escape(title)}",
                "BEGIN:VALARM",
                "ACTION:DISPLAY",
                f"DESCRIPTION:{_escape(title)}",
                "TRIGGER:PT0M",
                "END:VALARM",
            ],
        )

    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold(line) for line in lines) + "\r\n"


# Links -------------------------------------------------------------------------------------------


def _links(request: Request, token: str | None) -> CalendarLink:
    if not token:
        return CalendarLink(url=None, google_url=None)
    base = (
        get_settings().public_api_url.rstrip("/")
        or str(request.base_url).rstrip("/") + get_settings().api_prefix
    )
    if base.startswith("http://") and "localhost" not in base and "127.0.0.1" not in base:
        base = "https://" + base.removeprefix("http://")  # behind Render's proxy
    url = f"{base}/calendar/feed/{token}.ics"
    webcal = re.sub(r"^https?://", "webcal://", url)
    return CalendarLink(url=url, google_url=f"https://calendar.google.com/calendar/r?cid={webcal}")


@router.get("/link")
async def get_link(request: Request, db: UserDb) -> CalendarLink:
    token = (
        await db.execute(text("select calendar_token from profiles where id = (select auth.uid())"))
    ).scalar()
    return _links(request, token)


@router.post("/link")
async def make_link(request: Request, db: UserDb, sessions: Sessions) -> CalendarLink:
    """Turns the calendar link on, or replaces it (the old link stops working)."""
    me = (await db.execute(text("select auth.uid()"))).scalar_one()
    token = secrets.token_urlsafe(32)
    async with service_session(sessions) as service:
        await service.execute(
            text("update profiles set calendar_token = :t where id = :id"), {"t": token, "id": me}
        )
    return _links(request, token)


@router.delete("/link", status_code=status.HTTP_204_NO_CONTENT)
async def remove_link(db: UserDb, sessions: Sessions) -> None:
    me = (await db.execute(text("select auth.uid()"))).scalar_one()
    async with service_session(sessions) as service:
        await service.execute(
            text("update profiles set calendar_token = null where id = :id"), {"id": me}
        )


@router.get("/feed/{token}.ics")
async def feed(token: str, sessions: Sessions) -> Response:
    """The calendar itself. No sign-in: the token in the link is the key."""
    if not TOKEN.match(token):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    async with service_session(sessions) as db:
        profile = (
            (
                await db.execute(
                    text("select id, full_name, timezone from profiles where calendar_token = :t"),
                    {"t": token},
                )
            )
            .mappings()
            .first()
        )
        if profile is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
        subjects = (
            (
                await db.execute(
                    text(
                        "select id, name, exam_date, schedule from subjects "
                        "where user_id = :uid order by name"
                    ),
                    {"uid": profile["id"]},
                )
            )
            .mappings()
            .all()
        )
        reminders = (
            (
                await db.execute(
                    text(
                        "select id, message, subject_name, due_at from reminders "
                        "where user_id = :uid and due_at > now() - interval '30 days' "
                        "order by due_at limit 500"
                    ),
                    {"uid": profile["id"]},
                )
            )
            .mappings()
            .all()
        )
    try:
        zone = ZoneInfo(profile["timezone"] or "Asia/Karachi")
    except ZoneInfoNotFoundError:
        zone = ZoneInfo("Asia/Karachi")
    body = build_feed(
        (profile["full_name"] or "").split(" ")[0],
        zone.key,
        [dict(s) for s in subjects],
        [dict(r) for r in reminders],
        datetime.now(zone).date(),
    )
    return Response(
        content=body,
        media_type="text/calendar; charset=utf-8",
        headers={
            "Cache-Control": "private, max-age=900",
            "Content-Disposition": 'inline; filename="intelliprep.ics"',
        },
    )
