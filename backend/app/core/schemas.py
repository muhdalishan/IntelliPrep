import random
from typing import Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

MAX_NOTES_CHARS = 60_000  # about 15k tokens; keeps one request's cost bounded


class NotesRequest(BaseModel):
    """Notes to work from, a topic to focus on, or both (a topic alone is allowed)."""

    text: str = Field(default="", max_length=MAX_NOTES_CHARS, description="The student's notes")
    focus: str | None = Field(
        default=None,
        max_length=500,
        description="Topic to focus on, or to teach when there are no notes",
    )
    subject_id: UUID | None = Field(
        default=None,
        description="An account subject: a topic typed with no notes is taught from its documents",
    )

    @model_validator(mode="after")
    def _notes_or_topic(self) -> Self:
        if not self.text.strip() and not (self.focus and self.focus.strip()):
            raise ValueError("Attach notes or type a topic.")
        return self


class MultipleChoice(BaseModel):
    """One multiple-choice question, as quizzes and the adaptive exam generate it."""

    question: str
    options: list[str]
    correct_index: int
    explanation: str
    topic: str


_RANDOM = random.SystemRandom()


def mix_options[Q: MultipleChoice](q: Q) -> Q:
    """The same question with its options in random order.

    The AI tends to put the right answer first, which would let a student score by always
    picking A (and make weak-point tracking meaningless), so every question is shuffled.
    """
    order = list(range(len(q.options)))
    _RANDOM.shuffle(order)
    return q.model_copy(
        update={
            "options": [q.options[i] for i in order],
            "correct_index": order.index(q.correct_index),
        }
    )


def is_well_formed(q: MultipleChoice) -> bool:
    """Exactly 4 different options, a valid answer and some question text."""
    return (
        bool(q.question.strip())
        and len(q.options) == 4
        and len({o.strip().lower() for o in q.options}) == 4
        and 0 <= q.correct_index < 4
    )
