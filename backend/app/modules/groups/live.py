"""Live group connections: instant chat updates, who's online, typing, and video meetings.

Each open group page keeps one WebSocket to /groups/{id}/live. The first message must be
{"type": "auth", "token": "<Supabase access token>"} (sent as a message, not in the URL, so it
never lands in access logs); the server checks the token and that the student is a member.

Meetings: audio and video run on Daily (see app/core/daily.py). This hub keeps who is in the
group's call (for the Join banner and the people list), raised hands and reactions, and hands each
participant a token for the group's private Daily room.

State lives in this process, so live events reach only people connected to the same instance.
Several instances (Vercel starts more under load) would need a shared bus such as Redis for
`publish`; until then chat falls back to the page's polling.
"""

import asyncio
import json
import logging
from dataclasses import dataclass, field
from typing import Annotated, Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.core import daily
from app.core.blocks import AccountBlocked
from app.core.config import get_settings
from app.core.security import CurrentUser, dev_user, get_current_user, user_from_token
from app.db.session import get_sessionmaker, user_session

log = logging.getLogger(__name__)

router = APIRouter(prefix="/groups", tags=["groups"])

AUTH_SECONDS = 10
MAX_MESSAGE_BYTES = 64_000
MAX_IN_CALL = 12


@dataclass
class Connection:
    id: str
    user_id: str
    name: str
    socket: WebSocket


@dataclass
class Participant:
    connection: str
    user_id: str
    name: str
    mic: bool = True
    cam: bool = True
    screen: bool = False
    hand: bool = False

    def public(self) -> dict[str, Any]:
        return {
            "connection": self.connection,
            "user_id": self.user_id,
            "name": self.name,
            "mic": self.mic,
            "cam": self.cam,
            "screen": self.screen,
            "hand": self.hand,
        }


@dataclass
class Room:
    connections: dict[str, Connection] = field(default_factory=dict)
    call: dict[str, Participant] = field(default_factory=dict)
    call_started_by: str | None = None


class Hub:
    def __init__(self) -> None:
        self.rooms: dict[str, Room] = {}

    def room(self, group_id: str) -> Room:
        return self.rooms.setdefault(group_id, Room())

    async def _send(self, connection: Connection, event: dict[str, Any]) -> None:
        try:
            await connection.socket.send_text(json.dumps(event, default=str))
        except Exception:  # a socket closing mid-send is cleaned up by its own handler
            log.debug("Couldn't send to %s", connection.id)

    async def publish(
        self, group_id: UUID | str, event: dict[str, Any], skip: str | None = None
    ) -> None:
        """Sends an event to everyone with the group open (except the `skip` connection)."""
        room = self.rooms.get(str(group_id))
        if not room:
            return
        await asyncio.gather(
            *(self._send(c, event) for cid, c in list(room.connections.items()) if cid != skip)
        )

    def presence(self, room: Room) -> dict[str, Any]:
        online = sorted({c.user_id for c in room.connections.values()})
        return {"type": "presence", "online": online}

    def call_state(self, room: Room) -> dict[str, Any]:
        return {
            "type": "call",
            "active": bool(room.call),
            "started_by": room.call_started_by,
            "participants": [p.public() for p in room.call.values()],
        }

    async def leave_call(self, group_id: str, room: Room, connection_id: str) -> None:
        if room.call.pop(connection_id, None) is None:
            return
        if not room.call:
            room.call_started_by = None
        await self.publish(group_id, {"type": "call_left", "connection": connection_id})
        await self.publish(group_id, self.call_state(room))


hub = Hub()


async def _authenticate(socket: WebSocket, group_id: UUID) -> tuple[CurrentUser, str] | None:
    try:
        first = json.loads(await asyncio.wait_for(socket.receive_text(), AUTH_SECONDS))
    except (TimeoutError, ValueError, WebSocketDisconnect):
        return None
    if not isinstance(first, dict) or first.get("type") != "auth":
        return None
    token = first.get("token")
    settings = get_settings()
    try:
        if token:
            user = user_from_token(str(token))
        elif settings.local_dev_auth:
            user = dev_user(first.get("dev_user"))
        else:
            return None
    except HTTPException:
        return None
    try:
        name = await _member_name(user, group_id)
    except AccountBlocked:
        return None
    return None if name is None else (user, name)


async def _member_name(user: CurrentUser, group_id: UUID) -> str | None:
    """The student's name if they're in the group, otherwise None."""
    async with user_session(get_sessionmaker(), user) as db:
        member = (
            await db.execute(
                text("select l.full_name from group_member_list(:gid) l where l.user_id = :uid"),
                {"gid": group_id, "uid": user.id},
            )
        ).first()
    return None if member is None else member[0] or "Student"


async def _handle(group_id: str, room: Room, me: Connection, event: dict[str, Any]) -> None:
    kind = event.get("type")
    if kind == "typing":
        await hub.publish(
            group_id, {"type": "typing", "user_id": me.user_id, "name": me.name}, skip=me.id
        )
    elif kind == "call_join":
        if me.id not in room.call and len(room.call) >= MAX_IN_CALL:
            await hub._send(me, {"type": "call_full", "limit": MAX_IN_CALL})
            return
        if not room.call:
            room.call_started_by = me.name
        room.call[me.id] = Participant(
            connection=me.id,
            user_id=me.user_id,
            name=me.name,
            mic=bool(event.get("mic", True)),
            cam=bool(event.get("cam", True)),
        )
        await hub.publish(group_id, hub.call_state(room))
    elif kind == "call_update" and me.id in room.call:
        participant = room.call[me.id]
        for flag in ("mic", "cam", "screen", "hand"):
            if flag in event:
                setattr(participant, flag, bool(event[flag]))
        await hub.publish(group_id, hub.call_state(room))
    elif kind == "call_leave":
        await hub.leave_call(group_id, room, me.id)
    elif kind == "reaction_burst" and me.id in room.call:
        # A quick emoji shown over a participant's video, like in Meet.
        emoji = str(event.get("emoji", ""))[:8]
        if emoji:
            await hub.publish(
                group_id, {"type": "reaction_burst", "connection": me.id, "emoji": emoji}
            )


@router.websocket("/{group_id}/live")
async def live(socket: WebSocket, group_id: UUID) -> None:
    await socket.accept()
    who = await _authenticate(socket, group_id)
    if who is None:
        await socket.close(code=4401, reason="Not allowed")
        return
    key = str(group_id)
    room = hub.room(key)
    user, name = who
    me = Connection(id=uuid4().hex[:12], user_id=user.id, name=name, socket=socket)
    room.connections[me.id] = me
    await hub._send(me, {"type": "welcome", "connection": me.id, "user_id": me.user_id})
    await hub.publish(key, hub.presence(room))
    await hub._send(me, hub.call_state(room))
    try:
        while True:
            raw = await socket.receive_text()
            if len(raw) > MAX_MESSAGE_BYTES:
                continue
            try:
                event = json.loads(raw)
            except ValueError:
                continue
            if isinstance(event, dict):
                await _handle(key, room, me, event)
    except WebSocketDisconnect:
        pass
    finally:
        room.connections.pop(me.id, None)
        await hub.leave_call(key, room, me.id)
        if room.connections:
            await hub.publish(key, hub.presence(room))
        else:
            hub.rooms.pop(key, None)


class MeetingPassIn(BaseModel):
    connection: str = Field(min_length=1, max_length=40)


class MeetingPassOut(BaseModel):
    url: str
    token: str


@router.post("/{group_id}/meeting/pass")
async def meeting_pass(
    group_id: UUID,
    body: MeetingPassIn,
    user: Annotated[CurrentUser, Depends(get_current_user)],
) -> MeetingPassOut:
    """A token to join the group's video room, for a member connected to the group's live page."""
    room = hub.rooms.get(str(group_id))
    me = room.connections.get(body.connection) if room else None
    name = me.name if me and me.user_id == user.id else None
    if me is None and get_settings().vercel:
        # The live connection may be on another instance, so check membership instead.
        name = await _member_name(user, group_id)
    if name is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Open the group first, then join the meeting.",
        )
    try:
        granted = await daily.meeting_pass(group_id, body.connection, name)
    except daily.MeetingsUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    return MeetingPassOut(url=granted.url, token=granted.token)


@router.get("/meeting/status")
async def meeting_status(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
) -> dict[str, bool]:
    """Whether video meetings are set up on this server."""
    return {"enabled": daily.enabled()}
