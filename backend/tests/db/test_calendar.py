"""The calendar feed: exam dates, weekly classes and reminders; private, replaceable, removable."""

from datetime import date
from typing import Annotated

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.security import CurrentUser, get_current_user
from app.db.session import get_sessionmaker, get_user_db, user_session
from app.main import app
from app.modules.calendar.router import build_feed, parse_class_time


@pytest.fixture
def client(pg_uri):
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async def test_db(user: Annotated[CurrentUser, Depends(get_current_user)]):
        async with user_session(factory, user) as session:
            yield session

    app.dependency_overrides[get_user_db] = test_db
    app.dependency_overrides[get_sessionmaker] = lambda: factory
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def students(db, make_token):
    def headers(name):
        uid = db.new_user(name)
        return {"Authorization": f"Bearer {make_token(sub=str(uid))}"}

    return headers("Alice Khan"), headers("Bob")


@pytest.mark.parametrize(
    ("label", "expected"),
    [
        ("10:00 AM", (10, 0)),
        ("2:30 pm", (14, 30)),
        ("14:15", (14, 15)),
        ("12 am", (0, 0)),
        ("9am", (9, 0)),
        ("noon-ish", None),
        ("25:00", None),
    ],
)
def test_class_times_are_read_from_how_students_write_them(label, expected) -> None:
    assert parse_class_time(label) == expected


def test_feed_has_exams_weekly_classes_and_reminders() -> None:
    from datetime import UTC, datetime

    subjects = [
        {
            "id": "s1",
            "name": "Data Structures, II",
            "exam_date": date(2026, 12, 15),
            "schedule": [
                {"day": "Wednesday", "time": "10:00 AM", "room": "Lab 3", "type": "Lab"},
                {"day": "Someday", "time": "10:00"},
            ],
        }
    ]
    reminders = [
        {
            "id": "r1",
            "message": "Revise heaps",
            "subject_name": "DSA",
            "due_at": datetime(2026, 12, 2, 4, 0, tzinfo=UTC),
        }
    ]
    feed = build_feed("Alice", "Asia/Karachi", subjects, reminders, date(2026, 12, 1))  # a Tuesday
    assert feed.startswith("BEGIN:VCALENDAR\r\n") and feed.endswith("END:VCALENDAR\r\n")
    assert "SUMMARY:Exam: Data Structures\\, II" in feed
    assert "DTSTART;VALUE=DATE:20261215" in feed and "DTEND;VALUE=DATE:20261216" in feed
    # Wednesday's lab starts the next day, repeats weekly, in the student's time zone.
    assert "DTSTART;TZID=Asia/Karachi:20261202T100000" in feed
    assert "RRULE:FREQ=WEEKLY;BYDAY=WE" in feed and "LOCATION:Lab 3" in feed
    assert feed.count("RRULE") == 1  # the unreadable day is skipped
    assert "SUMMARY:DSA: Revise heaps" in feed and "DTSTART:20261202T040000Z" in feed
    assert all(len(line.encode()) <= 75 for line in feed.split("\r\n"))


def test_long_lines_are_folded() -> None:
    subjects = [{"id": "s", "name": "A" * 200, "exam_date": date(2026, 12, 15), "schedule": []}]
    feed = build_feed("", "UTC", subjects, [], date(2026, 12, 1))
    assert "\r\n " in feed
    assert all(len(line.encode()) <= 75 for line in feed.split("\r\n"))
    assert "A" * 200 in feed.replace("\r\n ", "")


def test_link_is_private_replaceable_and_removable(client, students) -> None:
    alice, bob = students
    assert client.get("/api/calendar/link", headers=alice).json() == {
        "url": None,
        "google_url": None,
    }
    subject = client.post(
        "/api/workspace/subjects",
        json={
            "name": "OS",
            "exam_date": "2026-12-20",
            "schedule": [{"day": "Mon", "time": "9:00", "room": "", "type": "Lecture"}],
        },
        headers=alice,
    ).json()
    assert subject["id"]

    link = client.post("/api/calendar/link", headers=alice).json()
    assert link["url"].endswith(".ics") and "/api/calendar/feed/" in link["url"]
    assert link["google_url"].startswith("https://calendar.google.com/calendar/r?cid=webcal://")
    path = "/api" + link["url"].split("/api", 1)[1]

    feed = client.get(path)  # no sign-in: calendar apps can't send one
    assert feed.status_code == 200 and feed.headers["content-type"].startswith("text/calendar")
    assert "SUMMARY:Exam: OS" in feed.text and "X-WR-CALNAME:IntelliPrep · Alice" in feed.text
    # Bob's own link shows only Bob's calendar.
    bobs_url = client.post("/api/calendar/link", headers=bob).json()["url"]
    bobs_feed = client.get("/api" + bobs_url.split("/api", 1)[1])
    assert bobs_feed.status_code == 200 and "Exam: OS" not in bobs_feed.text

    # Replacing it stops the old link; removing it stops all.
    renewed = client.post("/api/calendar/link", headers=alice).json()
    assert client.get(path).status_code == 404
    new_path = "/api" + renewed["url"].split("/api", 1)[1]
    assert client.get(new_path).status_code == 200
    assert client.delete("/api/calendar/link", headers=alice).status_code == 204
    assert client.get(new_path).status_code == 404
    assert client.get("/api/calendar/feed/short.ics").status_code == 404
