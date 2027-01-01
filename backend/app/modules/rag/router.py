"""Retrieval: embeddings, hybrid search, reranking, grounded answers with citations.

Ask a question about a subject (or across all of them); the answer comes only from the passages
found in the indexed documents, with the document and pages each point came from. When nothing
relevant is found, the student is told it isn't in their notes and no AI call is made.

It's a conversation: earlier questions and answers are sent back, so a follow-up such as "and
why is that?" is searched together with the question before it and answered in context. Each
answer suggests a few next questions the notes can answer.
"""

import re
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.core import llm
from app.core.usage import AIQuota
from app.db.session import UserDb
from app.modules.rag.search import RERANK_CANDIDATES, Passage, hybrid_search, rerank

router = APIRouter(prefix="/rag", tags=["rag"])

NOT_IN_NOTES = "I couldn't find this in your notes for this subject."
NOT_IN_ANY_NOTES = "I couldn't find this in any of your notes."

INSTRUCTIONS = """You answer a university student's question using only the numbered sources from
their own notes. Explain clearly, like a good teacher, in a few short paragraphs or a list.
After each fact, cite the source it came from in square brackets, e.g. [2].
If the sources don't contain the answer, set in_notes to false and say so in one sentence;
never fill gaps from general knowledge. sources_used lists every source number you cited.
follow_ups: up to three short questions the student might ask next that these sources can
answer (empty when in_notes is false)."""


class Exchange(BaseModel):
    question: str = Field(max_length=1_000)
    answer: str = Field(max_length=6_000)


class AskRequest(BaseModel):
    subject_id: UUID | None = Field(default=None, description="None searches every subject")
    document_ids: list[UUID] | None = Field(
        default=None,
        max_length=50,
        description="None searches every document in scope; an empty list returns no matches",
    )
    question: str = Field(min_length=3, max_length=1_000)
    history: list[Exchange] = Field(default_factory=list, max_length=6)
    k: int = Field(default=8, ge=1, le=20, description="How many passages to answer from")


class Citation(BaseModel):
    number: int
    document_id: UUID
    filename: str
    page_start: int
    page_end: int
    excerpt: str
    subject_id: UUID | None = None
    subject_name: str = ""


class AskResponse(BaseModel):
    answer: str
    in_notes: bool
    citations: list[Citation]
    follow_ups: list[str] = Field(default_factory=list)


class _Answer(BaseModel):
    answer: str
    in_notes: bool
    sources_used: list[int]
    follow_ups: list[str]


def _sources(passages: list[Passage]) -> str:
    blocks = []
    for number, p in enumerate(passages, start=1):
        pages = (
            f"p. {p.page_start}"
            if p.page_start == p.page_end
            else f"pp. {p.page_start}-{p.page_end}"
        )
        where = f"{p.subject_name}: {p.filename}" if p.subject_name else p.filename
        blocks.append(f"[{number}] {where}, {pages}\n{p.content}")
    return llm.as_notes("\n\n".join(blocks))


def _excerpt(content: str, limit: int = 280) -> str:
    flat = " ".join(content.split())
    return flat if len(flat) <= limit else flat[:limit].rsplit(" ", 1)[0] + "…"


@router.post("/query", dependencies=[AIQuota])
async def ask(body: AskRequest, db: UserDb) -> AskResponse:
    if body.subject_id is not None:
        visible = (
            await db.execute(
                text("select 1 from subjects where id = :sid"), {"sid": body.subject_id}
            )
        ).first()
        if visible is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found.")
    not_found = NOT_IN_NOTES if body.subject_id else NOT_IN_ANY_NOTES

    if body.document_ids is not None and not body.document_ids:
        return AskResponse(answer=not_found, in_notes=False, citations=[])

    question = body.question.strip()
    # Meaning search uses the question before it too, so "why?" finds the same topic.
    previous = body.history[-1].question.strip() if body.history else ""
    [vector] = await llm.embed([f"{previous}\n{question}" if previous else question])
    candidates = await hybrid_search(
        db,
        body.subject_id,
        question,
        vector,
        max(body.k * 2, RERANK_CANDIDATES),
        document_ids=body.document_ids,
    )
    passages = await rerank(f"{previous}\n{question}" if previous else question, candidates, body.k)
    if not passages:
        return AskResponse(answer=not_found, in_notes=False, citations=[])

    earlier = "".join(
        f"Earlier question: {e.question}\nEarlier answer: {e.answer}\n\n" for e in body.history
    )
    result = await llm.generate_structured(
        INSTRUCTIONS, f"{earlier}Question: {question}\n\n{_sources(passages)}", _Answer
    )
    # Trust the numbers the answer actually cites, and only ones that exist.
    cited = {int(n) for n in re.findall(r"\[(\d+)\]", result.answer)} | set(result.sources_used)
    citations = [
        Citation(
            number=number,
            document_id=p.document_id,
            filename=p.filename,
            page_start=p.page_start,
            page_end=p.page_end,
            excerpt=_excerpt(p.content),
            subject_id=p.subject_id,
            subject_name=p.subject_name,
        )
        for number, p in enumerate(passages, start=1)
        if number in cited
    ]
    in_notes = result.in_notes and bool(citations)
    follow_ups = [f.strip() for f in result.follow_ups if f.strip()][:3] if in_notes else []
    return AskResponse(
        answer=result.answer if in_notes else not_found,
        in_notes=in_notes,
        citations=citations,
        follow_ups=follow_ups,
    )
