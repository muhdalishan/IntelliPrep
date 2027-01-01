"""Ollie Live: a spoken call with Ollie about whatever the student is pointing at.

Sound goes straight between the browser and OpenAI. The server sets the call up, answers Ollie's
searches of the student's notes, and keeps the bill and the limits (see sessions.py).
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import text

from app.core.config import get_settings
from app.core.llm import AIUnavailable
from app.core.pricing import to_usd
from app.core.security import CurrentUser, get_current_user
from app.core.usage import (
    Allowance,
    UsageStore,
    check_quota,
    get_usage_store,
    metered,
    read_allowance,
)
from app.db.session import Sessions, user_session
from app.modules.live import calls, sessions
from app.modules.live.prompt import session_config
from app.modules.rag.grounding import find_passages, pages

router = APIRouter(prefix="/live", tags=["live"])

User = Annotated[CurrentUser, Depends(get_current_user)]
Store = Annotated[UsageStore, Depends(get_usage_store)]

NOTE_PASSAGES = 4
PASSAGE_CHARS = 700  # Ollie pays for these again on every later turn

# Real reports stay far below these: the model reads at most 128,000 tokens.
InputTokens = Annotated[int, Field(strict=True, ge=0, le=128_000)]
OutputTokens = Annotated[int, Field(strict=True, ge=0, le=4_096)]


class CachedTokens(BaseModel):
    text_tokens: InputTokens | None = None
    audio_tokens: InputTokens | None = None
    image_tokens: InputTokens | None = None


class InputDetails(CachedTokens):
    cached_tokens: InputTokens | None = None
    cached_tokens_details: CachedTokens | None = None


class OutputDetails(BaseModel):
    text_tokens: OutputTokens | None = None
    audio_tokens: OutputTokens | None = None


class ResponseUsage(BaseModel):
    total_tokens: Annotated[int, Field(strict=True, ge=0, le=132_096)] | None = None
    input_tokens: InputTokens | None = None
    output_tokens: OutputTokens | None = None
    input_token_details: InputDetails | None = None
    output_token_details: OutputDetails | None = None


class StartRequest(BaseModel):
    sdp: str = Field(pattern=r"^v=0", max_length=100_000)
    assistant_name: str = Field(default="Ollie", max_length=200)
    subject_id: UUID | None = None
    page_title: str | None = Field(default=None, max_length=1_000)

    @field_validator("subject_id", mode="before")
    @classmethod
    def _without_browser_subjects(cls, value: object) -> object:
        """A subject kept only in the browser has a short id of its own, and no notes here."""
        try:
            return UUID(value) if isinstance(value, str) else value
        except ValueError:
            return None


class StartResponse(BaseModel):
    id: UUID
    sdp: str
    model: str
    max_seconds: int


class UsageRequest(BaseModel):
    response_id: str | None = Field(default=None, min_length=1, max_length=200)
    usage: ResponseUsage | None = None

    @model_validator(mode="after")
    def _names_the_response(self) -> "UsageRequest":
        if self.usage and not self.response_id:
            raise ValueError("usage needs the response_id it belongs to")
        return self


class UsageResponse(BaseModel):
    left: float
    end: bool
    reason: str | None


class NotesRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)


class NotePassage(BaseModel):
    text: str
    source: str


class NotesResponse(BaseModel):
    passages: list[NotePassage]


class EndResponse(BaseModel):
    seconds: int
    cost_usd: float


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call not found.")


def why_end(allowance: Allowance, state: sessions.State) -> str | None:
    if allowance.plan.paused:
        return "AI is paused on your account. Contact your IntelliPrep admin."
    if not allowance.remaining:
        return "You've used today's AI allowance. It resets at midnight (Pakistan time)."
    if state.seconds >= sessions.MAX_SECONDS:
        return f"Calls last up to {sessions.MAX_SECONDS // 60} minutes. Start another to go on."
    return "This call has ended." if state.ended else None


async def _subject_name(factory: Sessions, user: CurrentUser, subject_id: UUID) -> str:
    async with user_session(factory, user) as db:
        name = await db.scalar(
            text("select name from subjects where id = :sid"), {"sid": subject_id}
        )
    if name is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found.")
    return name


@router.post("/sessions")
async def start(body: StartRequest, user: User, store: Store, factory: Sessions) -> StartResponse:
    await check_quota(store, user.id)
    subject = await _subject_name(factory, user, body.subject_id) if body.subject_id else None
    model = get_settings().openai_realtime_model
    session_id = await sessions.open_session(factory, user.id, model, body.subject_id)
    try:
        call = await calls.start(
            user.id, body.sdp, session_config(body.assistant_name, subject, body.page_title)
        )
    except AIUnavailable:
        await sessions.discard(factory, session_id)
        raise
    try:
        connected = await sessions.connect(factory, session_id, call.id)
    except Exception:
        await calls.hang_up(call.id)  # its id wasn't saved, so nothing could end it later
        raise
    if not connected:
        await sessions.hang_up(factory, session_id, call.id)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="You started another call with Ollie."
        )
    return StartResponse(id=session_id, sdp=call.sdp, model=model, max_seconds=sessions.MAX_SECONDS)


@router.post("/sessions/{session_id}/usage")
async def usage(
    session_id: UUID, body: UsageRequest, user: User, store: Store, factory: Sessions
) -> UsageResponse:
    report = None
    if body.response_id and body.usage:
        report = sessions.Report(body.response_id, body.usage.model_dump())
    state = await sessions.settle(factory, session_id, user.id, report=report)
    if state is None:
        raise _not_found()
    allowance = await read_allowance(store, user.id)
    reason = why_end(allowance, state)
    if reason and not state.ended:
        await sessions.end(factory, session_id)
    return UsageResponse(left=allowance.left, end=reason is not None, reason=reason)


@router.post("/sessions/{session_id}/notes")
async def notes(
    session_id: UUID, body: NotesRequest, user: User, store: Store, factory: Sessions
) -> NotesResponse:
    state = await sessions.settle(factory, session_id, user.id)
    if state is None:
        raise _not_found()
    if state.ended:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This call has ended.")
    await check_quota(store, user.id)
    async with metered(store, user.id, "live"):
        found = await find_passages(factory, user, state.subject_id, body.query, NOTE_PASSAGES)
    return NotesResponse(
        passages=[
            NotePassage(
                text=p.content[:PASSAGE_CHARS],
                source=f"{p.filename}, {pages(p.page_start, p.page_end)}",
            )
            for p in found
        ]
    )


@router.post("/sessions/{session_id}/end")
async def end(session_id: UUID, user: User, factory: Sessions) -> EndResponse:
    state = await sessions.end(factory, session_id, user.id)
    if state is None:
        raise _not_found()
    return EndResponse(seconds=state.seconds, cost_usd=to_usd(state.cost_micros))
