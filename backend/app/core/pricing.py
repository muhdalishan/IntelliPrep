"""What each AI call costs, in micro-dollars (1 US dollar = 1,000,000).

Prices are US dollars per 1 million tokens from OpenAI's pricing page, read 2027-01-01. That is
the same number as micro-dollars per token, so a cost is tokens times price, rounded up.

Where the provider's usage report leaves something out, the dearest price that could apply is
used, and a model missing from this list is billed high, so the budget never runs on free calls.
"""

import logging
import math
import re
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

log = logging.getLogger(__name__)

MICROS_PER_USD = 1_000_000


@dataclass(frozen=True)
class Rate:
    input: Decimal
    cached: Decimal
    output: Decimal


@dataclass(frozen=True)
class Price:
    text: Rate
    audio: Rate | None = None
    image: Rate | None = None

    @property
    def rates(self) -> dict[str, Rate]:
        by_kind = {"text": self.text, "audio": self.audio, "image": self.image}
        return {kind: rate for kind, rate in by_kind.items() if rate}


def _rate(input: str, cached: str, output: str) -> Rate:
    return Rate(Decimal(input), Decimal(cached), Decimal(output))


REALTIME_MINI = Price(
    text=_rate("0.60", "0.06", "2.40"),
    audio=_rate("10", "0.30", "20"),
    image=_rate("0.80", "0.08", "0"),
)

PRICES = {
    "gpt-5.4-mini": Price(_rate("0.75", "0.075", "4.50")),
    "gpt-5.4-nano": Price(_rate("0.20", "0.02", "1.25")),
    "gpt-4.1-mini": Price(_rate("0.40", "0.10", "1.60")),
    "gpt-5.6-luna": Price(_rate("0.20", "0.02", "1.20")),
    "gpt-6-luna": Price(_rate("0.10", "0.01", "0.50")),
    "text-embedding-3-small": Price(_rate("0.02", "0.02", "0")),
    "gpt-4o-mini-transcribe": Price(
        text=_rate("1.25", "1.25", "5.00"), audio=_rate("3.00", "3.00", "0")
    ),
    "gpt-realtime-2.1-mini": REALTIME_MINI,
    "gpt-realtime-mini": REALTIME_MINI,
}
# Above what the large models cost, so an unlisted one is noticed rather than undercharged.
UNKNOWN_TEXT = Price(_rate("10", "10", "60"))
UNKNOWN_REALTIME = Price(
    text=_rate("10", "10", "60"), audio=_rate("50", "50", "100"), image=_rate("10", "10", "0")
)

# Micro-dollars per second of sound, for reports that give a length instead of tokens.
PER_SECOND = {"whisper-1": Decimal(100), "gpt-4o-mini-transcribe": Decimal(50)}
UNKNOWN_PER_SECOND = Decimal(1000)

# gpt-5.4-mini-2026-03-17 is billed as gpt-5.4-mini. Any other ending may be a different model.
DATED = re.compile(r"-\d{4}-\d{2}-\d{2}$")


def to_micros(usd: float) -> int:
    return round(usd * MICROS_PER_USD)


def to_usd(micros: int) -> float:
    return micros / MICROS_PER_USD


def _lookup[T](table: dict[str, T], model: str, unknown: T) -> T:
    found = table.get(DATED.sub("", model))
    if found is None:
        log.warning("No price listed for the AI model %s: billing it at a high rate", model)
        return unknown
    return found


def _field(usage: Any, *names: str) -> Any:
    """The first of these fields that is set; a report is an SDK object or plain JSON."""
    for name in names:
        value = usage.get(name) if isinstance(usage, Mapping) else getattr(usage, name, None)
        if value is not None:
            return value
    return None


def _tokens(usage: Any, *names: str) -> int:
    value = _field(usage, *names)
    return value if type(value) is int and value > 0 else 0


def _input(usage: Any) -> int:
    return _tokens(usage, "input_tokens", "prompt_tokens")


def _output(usage: Any) -> int:
    return _tokens(usage, "output_tokens", "completion_tokens")


def total_tokens(usage: Any) -> int:
    return max(_tokens(usage, "total_tokens"), _input(usage) + _output(usage))


def _cost(price: Price, usage: Any) -> int:
    rates = price.rates
    sent, written = _input(usage), _output(usage)
    details = _field(usage, "input_token_details", "input_tokens_details", "prompt_tokens_details")
    written_details = _field(usage, "output_token_details", "output_tokens_details")
    if len(rates) == 1:
        sent_by_kind = {"text": sent}
        cached_by_kind = {"text": _tokens(details, "cached_tokens")}
        written_by_kind = {"text": written}
    else:
        cached = _field(details, "cached_tokens_details")
        sent_by_kind = {kind: _tokens(details, f"{kind}_tokens") for kind in rates}
        cached_by_kind = {kind: _tokens(cached, f"{kind}_tokens") for kind in rates}
        written_by_kind = {kind: _tokens(written_details, f"{kind}_tokens") for kind in rates}

    cost = Decimal(0)
    for kind, rate in rates.items():
        # Cached tokens are part of the input tokens, so they are taken out before the full price.
        from_cache = min(cached_by_kind[kind], sent_by_kind[kind])
        cost += from_cache * rate.cached + (sent_by_kind[kind] - from_cache) * rate.input
        cost += written_by_kind[kind] * rate.output

    dearest_input = max(rate.input for rate in rates.values())
    dearest_output = max(rate.output for rate in rates.values())
    cost += max(0, sent - sum(sent_by_kind.values())) * dearest_input
    cost += max(0, written - sum(written_by_kind.values())) * dearest_output
    # A total with no split into input and output.
    cost += (total_tokens(usage) - sent - written) * max(dearest_input, dearest_output)
    return math.ceil(cost)


def text_cost_micros(model: str, usage: Any) -> int:
    """For text, embedding and transcription calls. `usage` is the response's usage report."""
    return _cost(_lookup(PRICES, model, UNKNOWN_TEXT), usage)


def realtime_cost_micros(model: str, usage: Any) -> int:
    """For one answer in a live call. `usage` is the response.done event's response.usage."""
    return _cost(_lookup(PRICES, model, UNKNOWN_REALTIME), usage)


def audio_cost_micros(model: str, seconds: float) -> int:
    """For transcription billed by the length of the recording."""
    return math.ceil(Decimal(str(seconds)) * _lookup(PER_SECOND, model, UNKNOWN_PER_SECOND))
