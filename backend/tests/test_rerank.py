"""Reranking: the most useful passages first, then the rest; none if nothing helps."""

import asyncio
from uuid import uuid4

import pytest

from app.core import llm
from app.modules.rag import search
from app.modules.rag.search import Passage, rerank


def passage(text: str) -> Passage:
    return Passage(uuid4(), uuid4(), "notes.pdf", text, 1, 1, 0.03)


PASSAGES = [
    passage("Heaps are trees."),
    passage("AVL rotations fix balance."),
    passage("Lunch menu."),
]


@pytest.fixture
def ranking(monkeypatch):
    calls: list[dict] = []
    answer: dict = {}

    async def fake(instructions, input, schema, max_output_tokens=6000, fast=False):
        calls.append({"input": input, "fast": fast})
        if "error" in answer:
            raise llm.AIUnavailable("down")
        return schema(useful=answer["useful"])

    monkeypatch.setattr(llm, "generate_structured", fake)
    return calls, answer


def test_most_useful_first_then_the_rest(ranking) -> None:
    calls, answer = ranking
    answer["useful"] = [2, 1, 2, 9, 0]  # duplicates and numbers out of range are ignored
    ranked = asyncio.run(rerank("How do AVL trees stay balanced?", PASSAGES, k=8))
    assert [p.content for p in ranked][:2] == ["AVL rotations fix balance.", "Heaps are trees."]
    # Passages the model left out still follow, in the fused order: it sometimes misses one.
    assert [p.content for p in ranked][2:] == [p.content for p in PASSAGES[2:]]
    assert calls[0]["fast"] is True  # the quick model
    assert "[3] Lunch menu." in calls[0]["input"]


def test_keeps_at_most_k(ranking) -> None:
    _, answer = ranking
    answer["useful"] = [3, 2, 1]
    assert len(asyncio.run(rerank("q", PASSAGES, k=2))) == 2


def test_nothing_useful_means_nothing(ranking) -> None:
    _, answer = ranking
    answer["useful"] = []
    assert asyncio.run(rerank("What's the capital of France?", PASSAGES, k=8)) == []


def test_failure_keeps_the_fused_order(ranking) -> None:
    _, answer = ranking
    answer["error"] = True
    assert asyncio.run(rerank("q", PASSAGES, k=2)) == PASSAGES[:2]


def test_one_passage_needs_no_ranking(ranking) -> None:
    calls, _ = ranking
    assert asyncio.run(rerank("q", PASSAGES[:1], k=8)) == PASSAGES[:1]
    assert calls == []


def test_candidates_are_long_enough_to_choose_from() -> None:
    assert search.RERANK_CANDIDATES >= 8
