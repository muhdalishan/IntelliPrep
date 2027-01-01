"""Live calls with Ollie: one at a time, billed fairly whatever the browser says, always ended."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core import llm, maintenance
from app.core.usage import DatabaseUsageStore, get_usage_store, record_use
from app.db.session import get_sessionmaker
from app.main import app
from app.modules.live import calls, sessions
from app.modules.live import router as live

OFFER = {"sdp": "v=0\r\n", "assistant_name": "Ollie", "subject_id": None, "page_title": None}
# 100 audio tokens in at $10 and 500 out at $20 per million: $0.011
ANSWER = {
    "total_tokens": 600,
    "input_tokens": 100,
    "output_tokens": 500,
    "input_token_details": {"audio_tokens": 100, "text_tokens": 0, "cached_tokens": 0},
    "output_token_details": {"audio_tokens": 500, "text_tokens": 0},
}
ANSWER_MICROS = 11_000


@pytest.fixture
def factory(pg_uri):
    engine = create_async_engine(
        pg_uri.replace("postgresql://", "postgresql+asyncpg://"), poolclass=NullPool
    )
    return async_sessionmaker(engine, expire_on_commit=False)


@pytest.fixture
def client(factory):
    app.dependency_overrides[get_sessionmaker] = lambda: factory
    app.dependency_overrides[get_usage_store] = lambda: DatabaseUsageStore(factory)
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def phone(monkeypatch):
    """A pretend OpenAI: which calls were started and hung up, and whether it is working."""
    line = SimpleNamespace(configs=[], hung_up=[], can_start=True, can_hang_up=True)

    async def start(user_id, sdp, session):
        if not line.can_start:
            raise llm.AIUnavailable("Ollie couldn't start the call. Try again.")
        line.configs.append(session)
        return calls.Call(f"rtc_{uuid4().hex}", "v=0\r\nanswer")

    async def hang_up(call_id):
        if line.can_hang_up:
            line.hung_up.append(call_id)
        return line.can_hang_up

    monkeypatch.setattr(calls, "start", start)
    monkeypatch.setattr(calls, "hang_up", hang_up)
    return line


@pytest.fixture
def student(db, client, phone, make_token):
    """A student, with shortcuts for what the browser does on a call."""

    def make(name="Alice"):
        uid = str(db.new_user(name))
        headers = {"Authorization": f"Bearer {make_token(sub=uid)}"}

        def post(path, body=None):
            return client.post(f"/api/live/sessions{path}", json=body or {}, headers=headers)

        def report(call, response_id=None, usage=None):
            reply = post(f"/{call}/usage", {"response_id": response_id, "usage": usage})
            assert reply.status_code == 200, reply.text
            return reply.json()

        def spent():
            row = db.conn.execute(
                "select coalesce(sum(cost_micros), 0)::int as cost, "
                "coalesce(sum(seconds), 0)::int as seconds, "
                "coalesce(sum(requests), 0)::int as requests "
                "from ai_usage_detail where user_id = %s and feature = 'live'",
                (uid,),
            ).fetchone()
            return row["cost"], row["seconds"], row["requests"]

        def start(**more):
            reply = post("", OFFER | more)
            assert reply.status_code == 200, reply.text
            return reply.json()["id"]

        return SimpleNamespace(uid=uid, post=post, report=report, spent=spent, start=start)

    return make


@pytest.fixture
def pass_time(db):
    """Moves a call into the past, as if it had been going that long."""

    def move(call, seconds, silent=None):
        silent = seconds if silent is None else silent
        db.conn.execute(
            "update live_sessions set started_at = started_at - make_interval(secs => %s), "
            "last_seen_at = last_seen_at - make_interval(secs => %s) where id = %s",
            (seconds, silent, call),
        )

    return move


def row(db, call):
    return db.conn.execute("select * from live_sessions where id = %s", (call,)).fetchone()


def near(spent, cost, seconds, requests):
    """A test may take a second or two, which the clock counts too."""
    return (
        cost <= spent[0] <= cost + 300
        and seconds <= spent[1] <= seconds + 3
        and spent[2] == requests
    )


def test_a_call_from_start_to_end(db, student, phone, pass_time) -> None:
    alice = student()
    started = alice.post("", OFFER).json()
    assert started["sdp"] == "v=0\r\nanswer"
    assert (started["model"], started["max_seconds"]) == ("gpt-realtime-2.1-mini", 600)
    call = started["id"]

    pass_time(call, 30, silent=0)
    said = alice.report(call, "resp_1", ANSWER)
    assert (said["end"], said["reason"]) == (False, None)
    assert said["left"] == pytest.approx(1 - ANSWER_MICROS / 500_000)

    done = alice.post(f"/{call}/end").json()
    assert 30 <= done["seconds"] <= 33
    assert done["cost_usd"] == 0.011
    assert len(phone.hung_up) == 1 and row(db, call)["call_id"] is None
    spent = alice.spent()
    assert alice.post(f"/{call}/end").json() == done
    assert alice.spent() == spent and len(phone.hung_up) == 1


def test_a_replayed_answer_is_billed_once(student) -> None:
    alice = student()
    call = alice.start()
    for _ in range(3):
        alice.report(call, "resp_1", ANSWER)
    assert alice.spent()[::2] == (ANSWER_MICROS, 1)
    alice.report(call, "resp_2", ANSWER)
    assert alice.spent()[::2] == (2 * ANSWER_MICROS, 2)


def test_a_lying_browser_still_pays_for_the_time(student, pass_time) -> None:
    alice = student()
    call = alice.start()
    pass_time(call, 120)
    alice.report(call, "resp_1", {"total_tokens": 0, "input_tokens": 0, "output_tokens": 0})
    assert near(alice.spent(), 12_000, 120, 1)
    alice.report(call)
    assert near(alice.spent(), 12_000, 120, 1)
    pass_time(call, 60)
    alice.post(f"/{call}/end")
    assert near(alice.spent(), 18_000, 180, 1)


def test_reports_at_the_same_moment_are_each_counted_once(student, pass_time) -> None:
    alice = student()
    call = alice.start()
    pass_time(call, 60)
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda n: alice.report(call, f"resp_{n % 4}", ANSWER), range(8)))
        list(pool.map(lambda _: alice.report(call), range(8)))
    cost, seconds, requests = alice.spent()
    assert requests == 4 and 60 <= seconds <= 65
    assert cost == 4 * ANSWER_MICROS


def test_another_student_cannot_touch_the_call(db, student, phone) -> None:
    call = student().start()
    bob = student("Bob")
    for path, body in (
        ("usage", {"response_id": "r", "usage": ANSWER}),
        ("notes", {"query": "trees"}),
        ("end", {}),
    ):
        assert bob.post(f"/{call}/{path}", body).status_code == 404
    assert row(db, call)["ended_at"] is None and not phone.hung_up
    assert bob.spent() == (0, 0, 0)


def test_running_out_of_budget_ends_the_call(db, student, phone) -> None:
    alice = student()
    db.conn.execute(
        "insert into ai_credits (user_id, daily_micros, bonus_micros) values (%s, 15000, 5000)",
        (alice.uid,),
    )
    call = alice.start()
    assert alice.report(call, "resp_1", ANSWER)["end"] is False
    said = alice.report(call, "resp_2", ANSWER)
    assert said["end"] and said["left"] == 0 and "allowance" in said["reason"]
    assert row(db, call)["ended_at"] and len(phone.hung_up) == 1

    # The answer that was still on its way is billed, and the next call is refused.
    assert alice.report(call, "resp_3", ANSWER)["end"] is True
    assert alice.spent()[::2] == (3 * ANSWER_MICROS, 3)
    assert alice.post("", OFFER).status_code == 429


def test_pausing_a_student_ends_their_call(db, student, phone) -> None:
    alice = student()
    call = alice.start()
    db.conn.execute("insert into ai_credits (user_id, paused) values (%s, true)", (alice.uid,))
    said = alice.report(call)
    assert said["end"] and "paused" in said["reason"]
    assert len(phone.hung_up) == 1
    assert alice.post("", OFFER).status_code == 403


def test_a_call_ends_after_ten_minutes(db, student, phone, pass_time) -> None:
    alice = student()
    call = alice.start()
    pass_time(call, 700)
    said = alice.report(call)
    assert said["end"] and "10 minutes" in said["reason"]
    assert row(db, call)["ended_at"] and len(phone.hung_up) == 1
    assert alice.spent() == (60_000, 600, 0)


def test_starting_again_ends_the_call_before(db, student, phone, pass_time) -> None:
    alice, bob = student(), student("Bob")
    others = bob.start()
    first = alice.start()
    first_id = row(db, first)["call_id"]
    pass_time(first, 60)
    second = alice.start()
    assert phone.hung_up == [first_id]
    assert near(alice.spent(), 6_000, 60, 0)
    said = alice.report(first)
    assert (said["end"], said["reason"]) == (True, "This call has ended.")
    for call in (second, others):
        assert row(db, call)["ended_at"] is None


def test_a_call_replaced_while_connecting_is_hung_up(db, student, phone, monkeypatch) -> None:
    alice = student()
    connect = calls.start

    async def slow(*args):
        db.conn.execute(
            "update live_sessions set ended_at = now() where user_id = %s", (alice.uid,)
        )
        return await connect(*args)

    monkeypatch.setattr(calls, "start", slow)
    assert alice.post("", OFFER).status_code == 409
    assert len(phone.hung_up) == 1


def test_when_openai_fails_nothing_is_kept_or_charged(db, student, phone) -> None:
    alice = student()
    phone.can_start = False
    reply = alice.post("", OFFER)
    assert reply.status_code == 503 and "couldn't start" in reply.json()["detail"]
    kept = db.conn.execute(
        "select count(*) as n from live_sessions where user_id = %s", (alice.uid,)
    )
    assert kept.fetchone()["n"] == 0
    assert alice.spent() == (0, 0, 0)


def test_quiet_and_overlong_calls_are_cleaned_up(db, factory, student, phone, pass_time) -> None:
    db.conn.execute("update live_sessions set ended_at = now(), call_id = null")
    quiet, long, fine = (student(name) for name in ("Quiet", "Long", "Fine"))
    gone, endless, going = quiet.start(), long.start(), fine.start()
    pass_time(gone, 90)
    pass_time(endless, 900, silent=0)
    pass_time(going, 300, silent=10)

    phone.can_hang_up = False
    counts = asyncio.run(maintenance.run_once(factory))
    assert counts["live_calls"] == 2
    assert near(quiet.spent(), 9_000, 90, 0)
    assert long.spent()[0] == 60_000
    assert row(db, going)["ended_at"] is None and fine.spent() == (0, 0, 0)
    waiting = {row(db, gone)["call_id"], row(db, endless)["call_id"]}
    assert None not in waiting

    # Hanging up failed, so the next run tries again without charging again.
    phone.can_hang_up = True
    before = quiet.spent(), long.spent()
    assert asyncio.run(sessions.close_stale(factory)) == 0
    assert set(phone.hung_up) == waiting
    assert (quiet.spent(), long.spent()) == before
    assert asyncio.run(sessions.close_stale(factory)) == 0 and len(phone.hung_up) == 2


def test_notes_come_from_the_calls_subject(db, student, phone, monkeypatch) -> None:
    alice, bob = student(), student("Bob")
    subject = str(
        db.conn.execute(
            "insert into subjects (user_id, name) values (%s, 'Biology') returning id", (alice.uid,)
        ).fetchone()["id"]
    )
    assert bob.post("", OFFER | {"subject_id": subject}).status_code == 404
    searched = []

    async def find(_factory, user, subject_id, query, k):
        searched.append((user.id, str(subject_id), query))
        record_use("text-embedding-3-small", 10, 7)
        return [SimpleNamespace(content="c" * 5000, filename="L1.pdf", page_start=2, page_end=3)]

    monkeypatch.setattr(live, "find_passages", find)
    call = alice.start(subject_id=subject)
    assert "Subject: Biology" in phone.configs[-1]["instructions"]
    found = alice.post(f"/{call}/notes", {"query": "cells"}).json()
    assert found == {"passages": [{"text": "c" * live.PASSAGE_CHARS, "source": "L1.pdf, pp. 2-3"}]}
    assert searched == [(alice.uid, subject, "cells")]
    cost, _, requests = alice.spent()
    assert requests == 1 and 7 <= cost <= 307

    alice.post(f"/{call}/end")
    assert alice.post(f"/{call}/notes", {"query": "cells"}).status_code == 409
    assert len(searched) == 1


def test_time_already_paid_for_counts_toward_the_answers(db, student, pass_time) -> None:
    """The bill is the answers or the time, whichever is more, never both."""
    alice = student()
    call = alice.start()
    pass_time(call, 100)
    alice.report(call)
    assert near(alice.spent(), 10_000, 100, 0)
    alice.report(call, "resp_1", ANSWER)
    assert near(alice.spent(), ANSWER_MICROS, 100, 1)
    alice.post(f"/{call}/end")
    alice.report(call, "resp_2", ANSWER)  # still on its way when the call ended
    assert near(alice.spent(), 2 * ANSWER_MICROS, 100, 2)


def test_a_report_and_its_charge_are_saved_together(db, student, monkeypatch) -> None:
    alice = student()
    call = alice.start()

    async def broken(*args, **kwargs):
        raise RuntimeError("the database went away")

    with monkeypatch.context() as patch:
        patch.setattr(sessions, "add_charge", broken)
        with pytest.raises(RuntimeError):
            alice.report(call, "resp_1", ANSWER)
    assert row(db, call)["seen_responses"] == [] and alice.spent() == (0, 0, 0)
    alice.report(call, "resp_1", ANSWER)
    assert alice.spent()[::2] == (ANSWER_MICROS, 1)


def test_a_replaced_call_that_wont_hang_up_is_tried_again(
    db, factory, student, phone, monkeypatch
) -> None:
    alice = student()
    connect = calls.start

    async def slow(*args):
        db.conn.execute(
            "update live_sessions set ended_at = now() where user_id = %s", (alice.uid,)
        )
        return await connect(*args)

    monkeypatch.setattr(calls, "start", slow)
    phone.can_hang_up = False
    assert alice.post("", OFFER).status_code == 409
    phone.can_hang_up = True
    asyncio.run(sessions.close_stale(factory))
    assert len(phone.hung_up) == 1
    assert alice.spent() == (0, 0, 0)


def test_a_subject_kept_only_in_the_browser_can_be_talked_about(db, student, phone) -> None:
    alice = student()
    call = alice.start(subject_id="1735689600000")
    assert row(db, call)["subject_id"] is None
    assert "Subject:" not in phone.configs[-1]["instructions"]
