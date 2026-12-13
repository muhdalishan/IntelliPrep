"""The retrieval scoring used for the report: ranks, hit rates and MRR."""

from uuid import uuid4

from app.modules.rag.search import Passage
from app.scripts.eval_retrieval import Expected, first_hit, report, summarise


def passage(filename: str, start: int, end: int) -> Passage:
    return Passage(uuid4(), uuid4(), filename, "text", start, end, 0.03)


EXPECTED = Expected("How do AVL trees rebalance?", "week6.pdf", frozenset({12}))


def test_first_hit_needs_the_right_file_and_a_right_page() -> None:
    passages = [
        passage("week6.pdf", 3, 4),  # right file, wrong page
        passage("week7.pdf", 12, 12),  # right page, wrong file
        passage("week6.pdf", 11, 13),  # covers page 12
    ]
    assert first_hit(passages, EXPECTED) == 3
    assert first_hit(passages[:2], EXPECTED) is None


def test_summary_counts_misses_as_zero() -> None:
    scores = summarise([1, 2, None, 5])
    assert scores == {"hit@1": 0.25, "hit@3": 0.5, "hit@8": 0.75, "mrr": (1 + 0.5 + 0.2) / 4}
    assert summarise([])["mrr"] == 0


def test_report_shows_both_columns_and_each_question() -> None:
    text = report([2, None], [1, 3], [EXPECTED, EXPECTED])
    assert "| hit@1 | 0% | 50% |" in text
    assert "| MRR | 0.25 | 0.67 |" in text
    assert "| 2 | How do AVL trees rebalance? | miss | 3 |" in text
