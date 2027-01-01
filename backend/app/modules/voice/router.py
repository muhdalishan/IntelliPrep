"""The mic in Ollie's message box: a recording comes in, and what was said goes back as text.

OpenAI writes it out, which handles accents and Urdu-English mixing far better than browsers. It
counts towards the daily AI budget.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel

from app.core import llm
from app.core.security import CurrentUser, get_current_user
from app.core.usage import AIQuota
from app.modules.uploads.router import read_upload

router = APIRouter(prefix="/voice", tags=["voice"])

MAX_AUDIO_BYTES = 10 * 1024 * 1024  # about ten minutes of compressed speech
AUDIO_TYPES = {
    "audio/webm",
    "audio/mp4",
    "audio/mpeg",
    "audio/ogg",
    "audio/wav",
    "audio/x-wav",
    "audio/m4a",
    "audio/x-m4a",
}


class Transcript(BaseModel):
    text: str


@router.post("/transcribe", dependencies=[AIQuota])
async def transcribe(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    audio: Annotated[UploadFile, File()],
) -> Transcript:
    mime = (audio.content_type or "").split(";")[0].strip().lower()
    if mime not in AUDIO_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Send a recording (webm, mp4, ogg, wav or mp3).",
        )
    data = await read_upload(audio, user, MAX_AUDIO_BYTES)
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail="That recording is too long."
        )
    if not data:
        return Transcript(text="")
    text = await llm.transcribe(data, audio.filename or "speech.webm", mime)
    return Transcript(text=text)
