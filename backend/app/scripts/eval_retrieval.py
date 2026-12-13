"""Measure how well "Ask your notes" finds the right page, for the report.

Give it a question set for one subject whose notes are already uploaded: each question names the
file and the page(s) where the answer is. For every question it runs the real search, then
counts how often the right page comes first, in the top 3 and in the top 8, and the mean
reciprocal rank (MRR), both before and after reranking:

    uv run python -m app.scripts.eval_retrieval eval/retrieval_questions.json --out eval/results.md

The question file looks like eval/retrieval_questions.example.json. It uses DATABASE_URL and the
OpenAI key like the server does (each question costs one embedding and one quick ranking call).
"""

import argparse
import asyncio
import json
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID

from sqlalchemy import text

from app.core import llm
from app.core.security import CurrentUser
from app.db.session import get_sessionmaker, user_session
from app.modules.rag.search import RERANK_CANDIDATES, Passage, hybrid_search, rerank

TOP = (1, 3, 8)


@dataclass(frozen=True)
class Expected:
    question: str
    filename: str
    pages: frozenset[int]


def first_hit(passages: list[Passage], expected: Expected) -> int | None:
    """1-based rank of the first passage from the right file that covers a right page."""
    for rank, passage in enumerate(passages, start=1):
        covered = set(range(passage.page_start, passage.page_end + 1))
        if passage.filename == expected.filename and covered & expected.pages:
            return rank
    return None


def summarise(ranks: list[int | None]) -> dict[str, float]:
    """Hit rate at each cut-off, and MRR (a miss counts as 0)."""
    total = len(ranks) or 1
    scores = {f"hit@{k}": sum(1 for r in ranks if r is not None and r <= k) / total for k in TOP}
    scores["mrr"] = sum(1 / r for r in ranks if r is not None) / total
    return scores


def report(fused: list[int | None], reranked: list[int | None], questions: list[Expected]) -> str:
    before, after = summarise(fused), summarise(reranked)
    lines = [
        f"# Retrieval results ({len(questions)} questions)",
        "",
        "| Measure | Search only | With reranking |",
        "|---|---:|---:|",
        *(
            f"| {name} | {before[name]:.0%} | {after[name]:.0%} |"
            for name in before
            if name != "mrr"
        ),
        f"| MRR | {before['mrr']:.2f} | {after['mrr']:.2f} |",
        "",
        "| # | Question | Search rank | Reranked rank |",
        "|---:|---|---:|---:|",
    ]
    for n, (q, a, b) in enumerate(zip(questions, fused, reranked, strict=True), start=1):
        lines.append(f"| {n} | {q.question} | {a or 'miss'} | {b or 'miss'} |")
    return "\n".join(lines) + "\n"


def load(path: Path) -> tuple[UUID, list[Expected]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    questions = [
        Expected(item["question"], item["file"], frozenset(item["pages"]))
        for item in data["questions"]
    ]
    return UUID(data["subject_id"]), questions


async def run(path: Path) -> str:
    subject_id, questions = load(path)
    factory = get_sessionmaker()
    async with factory() as db:
        owner = (
            await db.execute(
                text("select user_id from subjects where id = :id"), {"id": subject_id}
            )
        ).scalar()
    if owner is None:
        raise SystemExit(f"No subject with the id {subject_id}.")
    user = CurrentUser(id=str(owner), email="", claims={"sub": str(owner), "role": "authenticated"})

    vectors = await llm.embed([q.question for q in questions])
    fused: list[int | None] = []
    reranked: list[int | None] = []
    for question, vector in zip(questions, vectors, strict=True):
        async with user_session(factory, user) as db:
            candidates = await hybrid_search(
                db, subject_id, question.question, vector, RERANK_CANDIDATES
            )
        fused.append(first_hit(candidates[: max(TOP)], question))
        reranked.append(first_hit(await rerank(question.question, candidates, max(TOP)), question))
    return report(fused, reranked, questions)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("questions", type=Path, help="question set (JSON)")
    parser.add_argument("--out", type=Path, help="also save the results as Markdown")
    args = parser.parse_args()
    result = asyncio.run(run(args.questions))
    print(result)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(result, encoding="utf-8")


if __name__ == "__main__":
    main()
