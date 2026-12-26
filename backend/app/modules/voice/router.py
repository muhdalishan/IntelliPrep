"""Nova's voice: speech to text for what students say, and a natural voice for its replies.

The wake word ("Hey Nova") is still heard by the browser, for free and without sending everything
the student says anywhere. Once Nova is listening for a command, the recording comes here and is
transcribed by OpenAI, which handles accents and Urdu-English mixing far better than browsers.
Replies are spoken with OpenAI's text to speech. Both count towards the daily AI budget.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.core import llm
from app.core.config import get_settings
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


class SpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=2_000)


@router.get("/status")
async def voice_status(_user: Annotated[CurrentUser, Depends(get_current_user)]) -> dict[str, bool]:
    """Whether server voice is available (it uses the OpenAI key)."""
    return {"enabled": bool(get_settings().openai_api_key)}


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


@router.post("/speak", dependencies=[AIQuota])
async def speak(
    body: SpeakIn, _user: Annotated[CurrentUser, Depends(get_current_user)]
) -> Response:
    audio = await llm.speak(body.text.strip())
    return Response(content=audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})
