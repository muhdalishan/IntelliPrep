"""Video meetings through Daily (daily.co).

Each study group has one private Daily room. Nobody can enter a private room without a meeting
token, and the API hands a token only to a member who is connected to the group's live page, so
the room is as private as the group. Daily carries the audio and video (and gets calls through
strict networks); the app keeps its own meeting screen, raised hands and reactions.

Without DAILY_API_KEY, meetings are off and the app says so.
"""

import time
from dataclasses import dataclass
from uuid import UUID

import httpx

from app.core.config import get_settings

API = "https://api.daily.co/v1"
TOKEN_HOURS = 4
MAX_PARTICIPANTS = 12


class MeetingsUnavailable(Exception):
    """Daily isn't set up, or didn't answer."""


@dataclass(frozen=True)
class MeetingPass:
    url: str
    token: str


def enabled() -> bool:
    return bool(get_settings().daily_api_key)


def room_name(group_id: UUID) -> str:
    return f"ip-{group_id.hex}"


def _headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {get_settings().daily_api_key}"}


async def _room_url(client: httpx.AsyncClient, name: str) -> str:
    """The group's room, made the first time someone opens a meeting."""
    found = await client.get(f"{API}/rooms/{name}", headers=_headers())
    if found.status_code == 200:
        return found.json()["url"]
    if found.status_code != 404:
        found.raise_for_status()
    made = await client.post(
        f"{API}/rooms",
        headers=_headers(),
        json={
            "name": name,
            "privacy": "private",
            "properties": {
                "max_participants": MAX_PARTICIPANTS,
                "enable_screenshare": True,
                "enable_chat": False,
                "enable_prejoin_ui": False,
                "enable_knocking": False,
            },
        },
    )
    if made.status_code == 400 and "already exists" in made.text:
        # Two people opened the first meeting at the same moment.
        again = await client.get(f"{API}/rooms/{name}", headers=_headers())
        again.raise_for_status()
        return again.json()["url"]
    made.raise_for_status()
    return made.json()["url"]


async def meeting_pass(group_id: UUID, participant: str, name: str) -> MeetingPass:
    """A token for one person to join their group's room for the next few hours.

    `participant` is their live connection id, so the meeting screen can match video tiles to
    the people in the group's call list (and their raised hands and reactions).
    """
    if not enabled():
        raise MeetingsUnavailable("Video meetings aren't set up on this server yet.")
    name_in_room = room_name(group_id)
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            url = await _room_url(client, name_in_room)
            response = await client.post(
                f"{API}/meeting-tokens",
                headers=_headers(),
                json={
                    "properties": {
                        "room_name": name_in_room,
                        "user_name": name[:60],
                        "user_id": participant[:36],
                        "exp": int(time.time()) + TOKEN_HOURS * 3600,
                        "eject_at_token_exp": True,
                        "enable_screenshare": True,
                    }
                },
            )
            response.raise_for_status()
            return MeetingPass(url=url, token=response.json()["token"])
    except httpx.HTTPError as exc:
        raise MeetingsUnavailable("The meeting service didn't respond. Try again.") from exc
