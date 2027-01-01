"""What AI calls cost: cached tokens, sound, unknown models and incomplete reports."""

import logging
from types import SimpleNamespace

import pytest

from app.core.pricing import (
    audio_cost_micros,
    realtime_cost_micros,
    text_cost_micros,
    total_tokens,
)

LIVE = "gpt-realtime-2.1-mini"


def text_usage(sent: int, cached: int, written: int) -> SimpleNamespace:
    return SimpleNamespace(
        input_tokens=sent,
        input_tokens_details=SimpleNamespace(cached_tokens=cached),
        output_tokens=written,
        total_tokens=sent + written,
    )


@pytest.mark.parametrize(
    ("model", "expected"),
    [
        ("gpt-5.4-mini", 750_000 + 4_500_000),
        ("gpt-5.4-nano", 200_000 + 1_250_000),
        ("gpt-4.1-mini", 400_000 + 1_600_000),
        ("gpt-5.6-luna", 200_000 + 1_200_000),
        ("gpt-6-luna", 100_000 + 500_000),
    ],
)
def test_a_million_tokens_each_way_costs_the_listed_price(model, expected) -> None:
    assert text_cost_micros(model, text_usage(1_000_000, 0, 1_000_000)) == expected


def test_cached_tokens_are_not_billed_twice() -> None:
    # 200 at full price (150), 800 from the cache (60) and 100 written (450).
    assert text_cost_micros("gpt-5.4-mini", text_usage(1000, 800, 100)) == 660


def test_costs_round_up() -> None:
    assert text_cost_micros("text-embedding-3-small", {"prompt_tokens": 1, "total_tokens": 1}) == 1
    assert text_cost_micros("gpt-5.4-mini", text_usage(4, 0, 0)) == 3
    assert text_cost_micros("gpt-5.4-mini", None) == 0


def test_dated_models_use_the_same_price() -> None:
    usage = text_usage(1000, 0, 0)
    assert text_cost_micros("gpt-5.4-mini-2026-03-17", usage) == 750


@pytest.mark.parametrize("model", ["gpt-9", "gpt-5.4-mini-pro", "gpt-5.4"])
def test_an_unknown_model_is_billed_high_and_logged(model, caplog) -> None:
    with caplog.at_level(logging.WARNING):
        assert text_cost_micros(model, text_usage(1000, 1000, 100)) == 16_000
    assert model in caplog.text


def test_a_live_answer_is_billed_by_kind() -> None:
    usage = {
        "total_tokens": 2200,
        "input_tokens": 2000,
        "output_tokens": 200,
        "input_token_details": {
            "text_tokens": 1000,
            "audio_tokens": 900,
            "image_tokens": 100,
            "cached_tokens": 900,
            "cached_tokens_details": {"text_tokens": 500, "audio_tokens": 400, "image_tokens": 0},
        },
        "output_token_details": {"text_tokens": 50, "audio_tokens": 150},
    }
    # Text 300 + 30, sound 5,000 + 120, image 80; then 120 of text and 3,000 of speech.
    assert realtime_cost_micros(LIVE, usage) == 8650
    assert realtime_cost_micros("gpt-realtime-mini-2025-12-15", usage) == 8650
    assert total_tokens(usage) == 2200


def test_missing_details_are_billed_at_the_dearest_rate() -> None:
    assert realtime_cost_micros(LIVE, {"input_tokens": 100, "output_tokens": 10}) == 1200
    # Cached, but not of which kind: no discount.
    cached = {"input_tokens": 100, "input_token_details": {"cached_tokens": 100}}
    assert realtime_cost_micros(LIVE, cached) == 1000
    assert realtime_cost_micros(LIVE, {"total_tokens": 100}) == 2000
    assert text_cost_micros("gpt-5.4-mini", {"total_tokens": 100}) == 450


@pytest.mark.parametrize(
    "usage",
    [{}, {"input_tokens": -5}, {"input_tokens": "9"}, {"input_token_details": "x"}, {"a": None}],
)
def test_nonsense_reports_cost_nothing_and_never_fail(usage) -> None:
    assert realtime_cost_micros(LIVE, usage) == 0


def test_recordings_by_length(caplog) -> None:
    assert audio_cost_micros("whisper-1", 60) == 6000
    assert audio_cost_micros("whisper-1", 0.001) == 1
    assert audio_cost_micros("gpt-4o-mini-transcribe", 60) == 3000
    assert audio_cost_micros("new-model", 60) == 60_000 and "new-model" in caplog.text
