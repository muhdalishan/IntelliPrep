"""The sentence shown under each of Ollie's sources."""

from uuid import uuid4

from app.modules.rag.grounding import QUOTE_LIMIT, best_sentence, sources
from app.modules.rag.search import Passage

PAGE = (
    "Chapter 4 covers graphs.\n"
    "Dijkstra's algorithm finds shortest paths when every edge weight is non-negative. "
    "Bellman-Ford handles negative weights but is slower. "
    "Heaps make the priority queue fast."
)


def test_picks_the_sentence_closest_to_the_answer() -> None:
    answer = "Dijkstra needs non-negative edge weights to find shortest paths."
    assert best_sentence(PAGE, answer).startswith("Dijkstra's algorithm finds shortest paths")
    assert best_sentence(PAGE, "Bellman-Ford copes with negative weights.").startswith(
        "Bellman-Ford handles"
    )


def test_no_quote_when_nothing_really_matches() -> None:
    assert best_sentence(PAGE, "Photosynthesis happens in chloroplasts.") == ""


def test_long_sentences_are_cut_at_a_word() -> None:
    long = "Shortest paths " + "with non-negative weights " * 30 + "end."
    quote = best_sentence(long, "shortest paths non-negative weights")
    assert len(quote) <= QUOTE_LIMIT + 1 and quote.endswith("…")


def test_sources_carry_quotes_only_when_given_the_answer() -> None:
    doc = uuid4()
    passage = Passage(uuid4(), doc, "graphs.pdf", PAGE, 3, 3, 0.05)
    [plain] = sources([passage])
    [quoted] = sources([passage], answer="Dijkstra needs non-negative edge weights.")
    assert plain.quote == ""
    assert quoted.quote.startswith("Dijkstra's algorithm")
    assert (quoted.filename, quoted.page_start) == ("graphs.pdf", 3)
