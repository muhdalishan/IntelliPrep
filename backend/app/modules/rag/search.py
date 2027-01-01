"""Hybrid search over a subject's chunks, or over every subject the student can see.

Two searches run inside Postgres and are merged with reciprocal rank fusion:
- vector search (pgvector, cosine distance, HNSW index) finds passages with similar meaning;
- full-text search (tsvector, GIN index) finds exact terms, names and formulas.

A passage scores 1 / (RRF_K + rank) in each list it appears in, so one ranked well in both wins.
The query runs in the student's own session: row-level security decides which chunks they can
see (their own, plus subjects shared with their groups).
"""

import logging
from dataclasses import dataclass
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import llm

log = logging.getLogger(__name__)

RRF_K = 60
CANDIDATES = 40

_HYBRID = text(
    """
    with vec as (
      select id, row_number() over (
               order by embedding operator(extensions.<=>) cast(:qvec as extensions.vector)) as r
      from document_chunks
      where (cast(:sid as uuid) is null or subject_id = cast(:sid as uuid))
        and (cast(:dids as uuid[]) is null or document_id = any(cast(:dids as uuid[])))
        and embedding is not null
      order by embedding operator(extensions.<=>) cast(:qvec as extensions.vector)
      limit :candidates
    ),
    txt as (
      select c.id, row_number() over (order by ts_rank_cd(c.content_tsv, q) desc) as r
      -- Any of the question's words (stop words dropped), ranked by how many match and how
      -- close together: requiring all of them found nothing for most natural questions.
      from document_chunks c,
           cast(replace(cast(plainto_tsquery('english', :question) as text), '&', '|') as tsquery) q
      where (cast(:sid as uuid) is null or c.subject_id = cast(:sid as uuid))
        and (cast(:dids as uuid[]) is null or c.document_id = any(cast(:dids as uuid[])))
        and c.content_tsv @@ q
      order by ts_rank_cd(c.content_tsv, q) desc
      limit :candidates
    )
    select c.id, c.document_id, d.filename, c.content, c.page_start, c.page_end,
           c.subject_id, s.name as subject_name,
           coalesce(1.0 / (:rrf_k + vec.r), 0) + coalesce(1.0 / (:rrf_k + txt.r), 0) as score
    from document_chunks c
    join documents d on d.id = c.document_id
    join subjects s on s.id = c.subject_id
    left join vec on vec.id = c.id
    left join txt on txt.id = c.id
    where vec.id is not null or txt.id is not null
    order by score desc
    limit :k
    """
)


@dataclass(frozen=True)
class Passage:
    id: UUID
    document_id: UUID
    filename: str
    content: str
    page_start: int
    page_end: int
    score: float
    subject_id: UUID | None = None
    subject_name: str = ""


async def hybrid_search(
    db: AsyncSession,
    subject_id: UUID | None,
    question: str,
    vector: list[float],
    k: int,
    document_ids: list[UUID] | None = None,
) -> list[Passage]:
    """The best k passages; `subject_id=None` searches all of the student's subjects.

    `document_ids=None` searches every document in scope; an empty list matches nothing.
    """
    if document_ids is not None and len(document_ids) == 0:
        return []
    rows = await db.execute(
        _HYBRID,
        {
            "sid": subject_id,
            "dids": document_ids,
            "question": question,
            "qvec": llm.as_vector(vector),
            "candidates": CANDIDATES,
            "rrf_k": RRF_K,
            "k": k,
        },
    )
    return [Passage(**row) for row in rows.mappings()]


# Reranking --------------------------------------------------------------------------------------
#
# Fusion ranks passages by how well they match the words and the meaning of the question, which
# brings in near misses. Before answering, the quick model reads the candidates and puts the ones
# that actually help answer the question first; the rest follow in the fused order, because the
# model sometimes misses a useful passage (in the retrieval test, dropping them lost the right page
# for 9 of 30 questions). If it finds nothing useful at all, the question isn't in the notes. If
# reranking fails for any reason, the fused order is kept.

RERANK_CANDIDATES = 16
RERANK_EXCERPT = 1400

RERANK_INSTRUCTIONS = """You rank passages from a student's notes by how useful each is for
answering their question. Return the numbers of the passages that help answer it, most useful
first. Leave out passages that don't help. Return an empty list if none help."""


class _Ranking(BaseModel):
    useful: list[int]


async def rerank(question: str, passages: list[Passage], k: int) -> list[Passage]:
    """The k best passages: the ones the model finds useful first, then the rest (or none)."""
    if len(passages) <= 1:
        return passages[:k]
    listing = "\n\n".join(
        f"[{n}] {p.content[:RERANK_EXCERPT]}" for n, p in enumerate(passages, start=1)
    )
    try:
        result = await llm.generate_structured(
            RERANK_INSTRUCTIONS,
            f"Question: {question}\n\nPassages:\n{llm.as_notes(listing)}",
            _Ranking,
            max_output_tokens=300,
            fast=True,
        )
        order = [n for n in dict.fromkeys(result.useful) if 1 <= n <= len(passages)]
    except Exception:  # noqa: BLE001 (reranking is an improvement, never a reason to fail)
        log.warning("Reranking failed; keeping the fused order", exc_info=True)
        return passages[:k]
    if not order:
        return []
    chosen = set(order)
    rest = [n for n in range(1, len(passages) + 1) if n not in chosen]
    return [passages[n - 1] for n in [*order, *rest]][:k]
