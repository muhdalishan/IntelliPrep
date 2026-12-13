"""The study assistant ("Hey Nova"): one assistant for typed and spoken messages.

It answers study questions like a tutor (in full when typed, in a few sentences when spoken) and
lists actions (save a note, set a reminder, add a task, open a section). The app carries the
actions out; the server only decides and validates them.

Answers draw on the student's own uploaded notes: the message is searched against the current
subject's documents (or all their subjects when none is open), and the best passages go to the
model with their file and page, which come back as sources the app shows under the reply.
"""

import json
import re
from collections.abc import AsyncIterator
from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core import llm
from app.core.security import CurrentUser, get_current_user
from app.core.usage import AIQuota, UsageStore, ai_quota_streamed, metered
from app.db.session import Sessions
from app.modules.assistant.streaming import FieldReader
from app.modules.rag.grounding import Source, find_passages, labelled, sources
from app.modules.rag.search import Passage

NOTE_PASSAGES = 6

router = APIRouter(prefix="/assistant", tags=["assistant"])

Section = Literal[
    "dashboard",
    "overview",
    "upload",
    "summary",
    "diagrams",
    "flashcards",
    "quiz",
    "exam",
    "weak-topics",
    "guess-engine",
    "studyroom",
    "kanban",
    "moodboard",
    "reminders",
]


class Action(BaseModel):
    type: Literal["add_note", "set_reminder", "add_task", "open_section", "set_exam_date"]
    subject_id: str | None
    title: str | None
    content: str | None
    """For notes: the note itself, in markdown (key points, formulas, examples)."""
    due: str | None
    """Reminders: local date and time, YYYY-MM-DDTHH:MM. Exam dates: YYYY-MM-DD."""
    section: Section | None


class Suggestion(BaseModel):
    action: Action
    reason: str
    """One short line the student sees, e.g. "Your exam is on Friday"."""


class _Decision(BaseModel):
    reply: str
    speech: str
    actions: list[Action]
    suggestions: list[Suggestion]
    follow_ups: list[str]
    end_conversation: bool


class SubjectRef(BaseModel):
    id: str = Field(max_length=64)
    name: str = Field(max_length=120)


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=6_000)


class CommandRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2_000)
    assistant_name: str = Field(default="Nova", min_length=1, max_length=30)
    now: str = Field(description="The student's local date and time, e.g. 2026-11-02T21:15 Mon")
    subjects: list[SubjectRef] = Field(default_factory=list, max_length=50)
    current_subject_id: str | None = Field(default=None, max_length=64)
    history: list[Turn] = Field(default_factory=list, max_length=16)
    voice: bool = Field(default=False, description="Spoken to: the reply is read aloud")


class CommandResponse(BaseModel):
    reply: str
    """The full answer for the screen, in markdown."""
    speech: str
    """What to say out loud: short, plain, no markdown."""
    actions: list[Action]
    """Things the student asked for, done now."""
    suggestions: list[Suggestion] = Field(default_factory=list)
    """Things worth doing that the student didn't ask for; shown for them to accept."""
    skipped: list[str]
    """Actions the model proposed that couldn't be carried out, in plain words."""
    follow_ups: list[str] = Field(default_factory=list)
    """Short questions the student might ask next."""
    end_conversation: bool = False
    """The student said goodbye or asked to stop: hands-free listening ends."""
    sources: list[Source] = Field(default_factory=list)
    """The student's own notes the reply drew on."""


def _instructions(name: str, voice: bool) -> str:
    talking = (
        "The student is TALKING to you and hears `speech` read aloud; they also see `reply`, "
        "so keep `reply` focused (under about 150 words) unless they ask for detail."
        if voice
        else "The student typed this and reads `reply`. Still fill `speech` (short, spoken)."
    )
    return f"""You are {name}, a warm, sharp study assistant and tutor for university students in
Pakistan preparing for exams. You understand what they mean, not just what they literally said:
use the recent conversation to resolve "it", "that", "the second one", "same for OS" and follow-ups.
If a request is genuinely ambiguous, ask one short clarifying question instead of guessing.

{talking}

reply (shown on screen, markdown):
- Study questions: teach like an excellent tutor. Open with the answer itself in 1-2 sentences
  (never write labels like "Direct answer:" or "Step-by-step:"),
  then explain step by step with a concrete example, and end with a memory hook or a quick check
  question when useful. Match length to the question: a definition is 2-4 sentences; "explain"
  or "how does X work" gets a fuller answer with structure.
- Formatting: short paragraphs; "-" bullets; numbered steps for procedures; **bold** key terms;
  `code` for identifiers; fenced code blocks with a language for code; ALWAYS a markdown table
  when comparing two or more things (e.g. BFS vs DFS: rows for order, data structure, time);
  LaTeX math as $...$ inline or $$...$$ on its own lines; "###" headings only
  for long answers with distinct parts. No emoji. Never pad.
- Requests that are only actions: one friendly sentence confirming what you did.
- Small talk: be brief and human.

speech (read aloud): 1-3 natural spoken sentences, no markdown, symbols or lists; say formulas in
words. For long answers, give the gist and say the details are on screen.

actions: ONLY what the student explicitly asked you to do ("remind me", "save/note this",
"make notes", "add to my plan", "set my exam date", "open"), done now. Statements and feelings
("my exam is on 15 Dec", "I keep forgetting X", "I have a quiz Friday") are never actions: offer
them as suggestions instead, and still help with what they said (e.g. explain X briefly).
- add_note: title + content (markdown). "Make notes on X" / "note this" / "save that" means write
  real study notes in content: the key points, definitions, formulas and an example from the
  conversation or your explanation, not just a title.
- set_reminder: message in title; due as local YYYY-MM-DDTHH:MM. Resolve "tomorrow", "tonight",
  "in 2 hours", "Friday at 9" from the current time. If no time is given, ask for one.
- add_task: a study task (title) for a subject's plan.
- set_exam_date: due as YYYY-MM-DD for the subject's exam.
- open_section: take the student to a section; "dashboard" for the home screen.
Use subject_id only from the subject list; default to the current subject. Notes may have no
subject (they go to the student's own board); tasks and exam dates need one, so ask if unclear.
Never claim to have done something that isn't in actions. Fill unused fields with null.

suggestions: things the student did NOT ask for but would clearly want, noticed in what they said
(at most 2, often none). Examples: they mention "my DSA exam is on 12 Dec" -> set_exam_date and a
revision reminder the evening before; they say "I always forget the AVL cases" -> a note with
them; they plan to "finish chapter 3 by Friday" -> a task. reason: at most 10 words, e.g.
"You mentioned your exam date". Offer them only here, not in reply or follow_ups.
Never suggest something already in actions, or that they declined.

follow_ups: 2-3 study questions the student might ask next, each under 8 words, in their voice, e.g.
"Show me a worked example" or "Quiz me on this" (empty for small talk or actions).
end_conversation: true only when they say goodbye, thanks-that's-all, or ask you to stop.

When passages from the student's notes are given, base study answers on them first and cite
inline like (Lecture 4.pdf, p. 12). If they don't cover it, answer from general knowledge and
say it isn't in their notes."""


# Words that make a message a request to do something. Without one, whatever the model wants to
# do becomes a suggestion the student approves, so nothing changes from a passing remark.
ASKING = re.compile(
    r"\b(" + "remind|reminder|alarm|note|notes|save|saving|add|set|make|create|put|write|"
    r"schedule|open|go to|take me|show me|book|record|remember|track|mark|update|"
    r"change" + r")\b",
    re.IGNORECASE,
)


def _asked(message: str) -> bool:
    return bool(ASKING.search(message))


def _validate(
    actions: list[Action], subject_ids: set[str], now: datetime | None, current: str | None
) -> tuple[list[Action], list[str]]:
    kept: list[Action] = []
    skipped: list[str] = []
    for action in actions:
        if action.subject_id not in subject_ids:
            fallback = current if current in subject_ids else None
            action = action.model_copy(update={"subject_id": fallback})
        if action.type == "set_reminder":
            try:
                due = datetime.fromisoformat(action.due or "")
            except ValueError:
                skipped.append("A reminder had no clear time, so it wasn't set.")
                continue
            if now and due < now:
                skipped.append("A reminder time was already in the past, so it wasn't set.")
                continue
            action = action.model_copy(update={"due": due.strftime("%Y-%m-%dT%H:%M")})
        if action.type == "set_exam_date":
            try:
                exam = date.fromisoformat((action.due or "")[:10])
            except ValueError:
                skipped.append("The exam date wasn't clear, so it wasn't saved.")
                continue
            if action.subject_id is None:
                skipped.append("I didn't know which subject the exam is for.")
                continue
            action = action.model_copy(update={"due": exam.isoformat()})
        if (
            action.type in ("add_note", "add_task", "set_reminder")
            and not (action.title or "").strip()
        ):
            skipped.append(f"A {action.type.replace('_', ' ')} had no text, so it was skipped.")
            continue
        if action.type == "add_task" and action.subject_id is None:
            skipped.append("I didn't know which subject to add the task to.")
            continue
        if action.type == "open_section" and action.section is None:
            continue
        kept.append(action)
    return kept, skipped


def _subject_uuid(value: str | None) -> UUID | None:
    try:
        return UUID(value) if value else None
    except ValueError:
        return None  # a subject kept only in this browser has no documents on the server


async def find_notes(
    sessions: Sessions, user: CurrentUser, subject_id: UUID | None, message: str
) -> list[Passage]:
    """Passages from the student's documents that match the message, best first."""
    return await find_passages(sessions, user, subject_id, message, NOTE_PASSAGES)


async def _prompt(
    body: CommandRequest, user: CurrentUser, sessions: Sessions
) -> tuple[str, list[Passage]]:
    """The model input for this message (context, matching notes, the conversation)."""
    subjects = "\n".join(f"- id {s.id}: {s.name}" for s in body.subjects) or "(no subjects yet)"
    current = next((s.name for s in body.subjects if s.id == body.current_subject_id), None)
    context = (
        f"Current local time: {body.now}\n"
        f"Current subject: {f'{current} (id {body.current_subject_id})' if current else 'none'}\n"
        f"Subjects:\n{subjects}"
    )
    conversation = "\n".join(
        f"{'Student' if t.role == 'user' else body.assistant_name}: {t.text}"
        for t in body.history[-12:]
    )
    passages = await find_notes(
        sessions, user, _subject_uuid(body.current_subject_id), body.message
    )
    notes = f"\n\nFrom the student's notes:\n{llm.as_notes(labelled(passages))}" if passages else ""
    prompt = (
        f"{context}{notes}\n\nRecent conversation:\n{conversation or '(none)'}"
        f"\n\nStudent: {body.message}"
    )
    return prompt, passages


@router.post("/command", dependencies=[AIQuota])
async def command(
    body: CommandRequest,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    sessions: Sessions,
) -> CommandResponse:
    prompt, passages = await _prompt(body, user, sessions)
    # Spoken conversation needs a quick turn-around; typed questions get the deeper pass.
    decision = await llm.generate_structured(
        _instructions(body.assistant_name, body.voice),
        prompt,
        _Decision,
        fast=body.voice,
    )
    return _respond(body, decision, passages)


@router.post("/command/stream")
async def command_stream(
    body: CommandRequest,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    store: Annotated[UsageStore, Depends(ai_quota_streamed)],
    sessions: Sessions,
) -> StreamingResponse:
    """The same answer as /command, with the reply streamed as it's written.

    Newline-delimited JSON: {"type": "delta", "text": "..."} lines while the reply is written,
    then {"type": "done", "result": <CommandResponse>}, or {"type": "error", "message": "..."}.
    """
    prompt, passages = await _prompt(body, user, sessions)

    async def lines() -> AsyncIterator[str]:
        reader = FieldReader("reply")
        async with metered(store, user.id):
            try:
                async for item in llm.stream_structured(
                    _instructions(body.assistant_name, body.voice),
                    prompt,
                    _Decision,
                    fast=body.voice,
                ):
                    if isinstance(item, _Decision):
                        result = _respond(body, item, passages).model_dump(mode="json")
                        yield json.dumps({"type": "done", "result": result}) + "\n"
                    elif text := reader.feed(item):
                        yield json.dumps({"type": "delta", "text": text}) + "\n"
            except llm.AIUnavailable as exc:
                yield json.dumps({"type": "error", "message": str(exc)}) + "\n"

    return StreamingResponse(lines(), media_type="application/x-ndjson")


def _respond(body: CommandRequest, decision: _Decision, passages: list[Passage]) -> CommandResponse:
    """Checks the model's actions and suggestions and builds the reply."""
    try:
        now = datetime.fromisoformat(body.now.split(" ")[0])
    except ValueError:
        now = None
    subject_ids = {s.id for s in body.subjects}
    current = body.current_subject_id
    actions, skipped = _validate(decision.actions, subject_ids, now, current)
    proposals = list(decision.suggestions)
    if not _asked(body.message):
        # Nothing was asked for: anything the model wanted to do is offered instead.
        proposals = [
            Suggestion(action=a, reason="You mentioned this")
            for a in actions
            if a.type != "open_section"
        ] + proposals
        actions = [a for a in actions if a.type == "open_section"]
    offered, _ = _validate([s.action for s in proposals], subject_ids, now, current)
    suggestions: list[Suggestion] = []
    for action in offered:
        duplicate = any(a.type == action.type and a.title == action.title for a in actions) or any(
            s.action.type == action.type and s.action.due == action.due for s in suggestions
        )
        if duplicate or len(suggestions) == 2:
            continue
        reason = next((s.reason for s in proposals if s.action.title == action.title), "")
        suggestions.append(Suggestion(action=action, reason=reason[:160]))
    reply = decision.reply.strip() or decision.speech.strip()
    return CommandResponse(
        reply=reply,
        speech=(decision.speech.strip() or reply)[:1_500],
        actions=actions,
        suggestions=suggestions,
        skipped=skipped,
        follow_ups=[f.strip() for f in decision.follow_ups if f.strip()][:3],
        end_conversation=decision.end_conversation,
        sources=sources(passages, limit=4, answer=reply),
    )
