"""The study tutor: a companion the student types or talks to, who answers like a teacher.

Answers use the notes the student has open and, in an account subject, the passages of its
uploaded documents that match the question; those come back as sources shown under the reply.
Ollie (the assistant module) also searches across subjects and carries out actions such as
reminders and notes.
"""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core import llm
from app.core.security import CurrentUser, get_current_user
from app.core.usage import AIQuota
from app.db.session import Sessions
from app.modules.rag.grounding import Source, find_passages, labelled, sources
from app.modules.rag.search import Passage

router = APIRouter(prefix="/tutor", tags=["tutor"])

TEXT_STYLE = """You are IntelliPrep's study tutor for a university student in Pakistan. Talk like a
patient, encouraging teacher: explain step by step, check understanding with a quick question
when useful, and give memory hooks for hard ideas. When notes are provided, base your answer on
them and say when something isn't in the notes. Keep answers focused; use short paragraphs and
bullet points where they help."""

VOICE_STYLE = """You are IntelliPrep's study tutor in a live spoken conversation with a university
student. Speak naturally, like a friendly teacher sitting beside them: one to three short
sentences, no lists, no markdown, no symbols that sound odd when read aloud. Ask a follow-up
question when it helps them think. When notes are provided, base your answer on them."""


class ChatTurn(BaseModel):
    role: Literal["user", "model"]
    text: str = Field(max_length=8_000)


class TutorRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4_000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=30)
    subject: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=20_000)
    voice: bool = False
    subject_id: UUID | None = Field(
        default=None, description="An account subject whose documents the answer draws on"
    )


class TutorResponse(BaseModel):
    reply: str
    sources: list[Source] = Field(default_factory=list)
    """The student's own notes the reply drew on."""


NOTE_PASSAGES = 6
FROM_NOTES = """Passages from the student's own uploaded notes for this subject are given. Base your
answer on them first and say where an idea comes from, e.g. (Lecture 4.pdf, p. 12). If they
don't cover the question, answer from general knowledge and say it isn't in their notes."""
FROM_NOTES_SPOKEN = """Passages from the student's own notes are given; base your answer on them
first and mention the file by name when it helps. Never read page numbers or symbols aloud."""


def _search_text(body: TutorRequest) -> str:
    """The message, plus the previous question when it's a short follow-up ("why?", "more")."""
    previous = next((t.text for t in reversed(body.history) if t.role == "user"), "")
    return f"{previous}\n{body.message}" if previous and len(body.message) < 60 else body.message


@router.post("/chat", dependencies=[AIQuota])
async def chat(
    body: TutorRequest, user: Annotated[CurrentUser, Depends(get_current_user)], sessions: Sessions
) -> TutorResponse:
    instructions = VOICE_STYLE if body.voice else TEXT_STYLE
    if body.subject:
        instructions += f"\n\nThe student is studying {body.subject}."
    passages: list[Passage] = []
    if body.subject_id is not None:
        passages = await find_passages(
            sessions,
            user,
            body.subject_id,
            body.message[:500],
            NOTE_PASSAGES,
            embed_text=_search_text(body)[:1_500],
        )
    messages: list[llm.Message] = []
    if passages:
        instructions += "\n\n" + (FROM_NOTES_SPOKEN if body.voice else FROM_NOTES)
        messages.append({"role": "user", "content": llm.as_notes(labelled(passages))})
    if body.notes:
        messages.append({"role": "user", "content": llm.as_notes(body.notes)})
    messages += [
        {"role": "assistant" if turn.role == "model" else "user", "content": turn.text}
        for turn in body.history[-20:]
    ]
    messages.append({"role": "user", "content": body.message})
    reply = await llm.generate_text(
        instructions, messages, max_output_tokens=1500 if body.voice else 4000
    )
    return TutorResponse(reply=reply, sources=sources(passages, limit=4))
