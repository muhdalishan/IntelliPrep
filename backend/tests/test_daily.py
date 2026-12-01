"""Meeting passes from Daily: one private room per group, made on first use; short-lived tokens."""

import asyncio
import json
import time
from uuid import uuid4

import httpx
import pytest

from app.core import daily
from app.core.config import get_settings


@pytest.fixture
def daily_api(monkeypatch):
    """A fake Daily API that keeps rooms in memory and records the requests it gets."""
    monkeypatch.setattr(get_settings(), "daily_api_key", "test-key")
    rooms: dict[str, dict] = {}
    requests: list[tuple[str, str, dict]] = []

    def handle(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content) if request.content else {}
        requests.append((request.method, request.url.path, body))
        assert request.headers["Authorization"] == "Bearer test-key"
        if request.method == "GET" and request.url.path.startswith("/v1/rooms/"):
            name = request.url.path.rsplit("/", 1)[1]
            if name in rooms:
                return httpx.Response(200, json=rooms[name])
            return httpx.Response(404, json={"error": "not-found"})
        if request.method == "POST" and request.url.path == "/v1/rooms":
            rooms[body["name"]] = {
                "name": body["name"],
                "url": f"https://ip.daily.co/{body['name']}",
            }
            return httpx.Response(200, json=rooms[body["name"]])
        if request.method == "POST" and request.url.path == "/v1/meeting-tokens":
            return httpx.Response(200, json={"token": "signed-token"})
        return httpx.Response(500)

    real = httpx.AsyncClient
    monkeypatch.setattr(
        daily.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handle), **kw)
    )
    return rooms, requests


def test_first_meeting_makes_a_private_room_then_reuses_it(daily_api) -> None:
    rooms, requests = daily_api
    group = uuid4()

    first = asyncio.run(daily.meeting_pass(group, "abc123def456", "Alice"))
    assert first == daily.MeetingPass(
        url=f"https://ip.daily.co/ip-{group.hex}",
        token="signed-token",  # noqa: S106
    )
    [made] = [body for method, path, body in requests if path == "/v1/rooms"]
    assert made["privacy"] == "private" and made["properties"]["max_participants"] == 12

    [token] = [body for method, path, body in requests if path == "/v1/meeting-tokens"]
    props = token["properties"]
    assert (props["room_name"], props["user_id"], props["user_name"]) == (
        f"ip-{group.hex}",
        "abc123def456",
        "Alice",
    )
    assert time.time() < props["exp"] <= time.time() + 4 * 3600 + 5

    requests.clear()
    asyncio.run(daily.meeting_pass(group, "zzz", "Bob"))
    assert [path for _, path, _ in requests] == [f"/v1/rooms/ip-{group.hex}", "/v1/meeting-tokens"]


def test_without_a_key_meetings_are_off(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "daily_api_key", "")
    assert daily.enabled() is False
    with pytest.raises(daily.MeetingsUnavailable):
        asyncio.run(daily.meeting_pass(uuid4(), "c", "Alice"))
