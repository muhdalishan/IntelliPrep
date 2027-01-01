"""Simulated user survey: AI student personas try IntelliPrep and fill in a feedback form.

This is not a substitute for real users. It is a cheap first pass that finds obvious gaps
before real students are asked. Each persona (a struggling first-year, a top student, a lecturer,
a student on a phone with poor internet...) is shown:
- a tour of every module, including its limits;
- real output from the running app: the dashboard, a quiz, the progress page, the mind map,
  exam predictions and an Ollie answer with its sources.
It then fills in the same form a real student would: a 1-5 rating per module, what is good, what
is bad, what to add, what to drop and anything else. The answers are grouped into themes and
written to a report, clearly labelled as simulated.

    uv run python -m app.scripts.persona_survey --out ../private-docs/SURVEY-RESULTS.md

Needs the local API running (it reads as the test students through X-Dev-User) and an OpenAI
key. It makes about a dozen AI calls (one per persona, one Ollie question, one to group themes).
"""

import argparse
import asyncio
import json
import statistics
from datetime import datetime
from pathlib import Path

import httpx
from pydantic import BaseModel, Field

from app.core import llm

# The form ------------------------------------------------------------------------------------

MODULES = [
    "Uploading notes (PDF, slides, recordings, scans)",
    "Mind map",
    "Summaries",
    "Flashcards",
    "Quizzes",
    "Timed exam",
    "Weak topics and My progress",
    "Exam predictions from past papers",
    "Ollie assistant (chat, typed or by mic)",
    "Planner, tasks and reminders",
    "Study groups, chat and meetings",
    "Boards (sticky notes and drawing)",
    "Diagram and equation explainer",
]

QUESTIONS = """Fill in the feedback form below as this student, honestly, from their point of view.
1. Rate each module from 1 (useless to me) to 5 (excellent), or 0 if you would never use it.
2. Would you recommend IntelliPrep to a classmate? 0-10.
3. Good: what works well (specific features, not general praise).
4. Bad: what is confusing, missing, slow, untrustworthy or annoying.
5. Add: features or changes you would want.
6. Omit: features you would remove or hide because they add clutter or nobody needs them.
7. Other suggestions.
8. The single change that would make you use it more."""


class Rating(BaseModel):
    module: str
    score: int = Field(ge=0, le=5)
    why: str


class SurveyAnswer(BaseModel):
    ratings: list[Rating]
    recommend: int = Field(ge=0, le=10)
    good: list[str]
    bad: list[str]
    add: list[str]
    omit: list[str]
    other: list[str]
    top_change: str


class Evidence(BaseModel):
    persona: str
    answer_number: int


class Theme(BaseModel):
    theme: str
    detail: str
    evidence: list[Evidence]


class Themes(BaseModel):
    good: list[Theme]
    bad: list[Theme]
    add: list[Theme]
    omit: list[Theme]
    other: list[Theme]
    priorities: list[str]


# The students -------------------------------------------------------------------------------

PERSONAS = [
    (
        "Ayesha",
        "First-year CS student, struggling with Data Structures, studies the night before, "
        "easily overwhelmed by busy screens.",
    ),
    (
        "Bilal",
        "Final-year top student who already uses ChatGPT and Anki; impatient, wants "
        "accuracy and speed, notices any wrong answer.",
    ),
    (
        "Dr. Farah",
        "Lecturer who would recommend tools to her class; cares about academic "
        "integrity, correctness and whether students actually learn.",
    ),
    (
        "Usman",
        "Student from a small town, studies only on a cheap Android phone with slow, "
        "patchy mobile data; worried about data use and cost.",
    ),
    (
        "Mei",
        "Exchange student, English is her second language; reads slowly and prefers "
        "simple wording and visual explanations.",
    ),
    (
        "Hassan",
        "Student with dyslexia and ADHD; long text blocks are hard, likes audio, "
        "short steps and reminders.",
    ),
    (
        "Zara",
        "Leads a 5-person study group for every course; organises meetings, shares notes, "
        "assigns topics to members.",
    ),
    (
        "Omar",
        "Works part-time, crams in the last week before exams, only wants what is most "
        "likely to come up.",
    ),
    (
        "Sana",
        "Sceptical of AI: worries about hallucinations, privacy of her notes and becoming "
        "dependent on it.",
    ),
    (
        "Ali",
        "Engineering student, maths-heavy subjects with handwritten derivations and "
        "circuit diagrams; scans his notebook.",
    ),
]

TOUR = """IntelliPrep AI is a web app (works in a phone browser too) for exam preparation from a
student's OWN course material. Modules:
- Subjects: each course is a subject with an exam date and timetable. Dashboard shows the next
  exam countdown, cards due, tasks and top predicted topics.
- Uploading notes: PDF, PowerPoint (.pptx, incl. speaker notes), audio lecture recordings
  (transcribed), text, and scanned pages (OCR). Up to 25 MB per file. Each file shows its
  processing status; extracted text cannot be edited.
- Mind map: the course drawn as a tree of chapters, topics and subtopics read from the notes.
  Each topic is coloured by how well this student knows it (red weak to green strong). Click a
  topic to practise it, ask Ollie, or get a summary. Has a colour legend, zoom and pan,
  expand/collapse all, and can be downloaded as PNG. The map is generated, not editable.
- Summaries: AI summary of a document or a typed topic, saved per subject.
- Flashcards: AI-made decks from notes, spaced repetition ("due today"), streaks, flag a card
  as weak.
- Quizzes: multiple-choice quizzes made from the notes, aimed at weak points. Wrong answers
  become weak topics; three right answers in a row clear one.
- Timed exam: answer everything in 10 minutes like the real exam, adapts to the student.
- Weak topics and My progress: exam readiness, chapter-by-chapter mastery from the last five
  answers per topic, strengths, weaknesses, and a study pathway (fix, try, strengthen, refresh).
- Exam predictions: upload past papers; topics ranked by how often and how recently they were
  asked, with every past question on each topic.
- Ollie assistant: chat, typed or by mic (answers stream in). Answers from the student's notes
  with the page cited; says so if the notes don't cover it. Can add tasks, notes, reminders,
  set exam dates and open sections.
- Planner, tasks and reminders: a kanban board per subject (to study / learning / practiced /
  mastered), reminders in the app, by email or Telegram, calendar feed.
- Study groups: share subjects with a group, live chat with files, video meetings with screen
  sharing.
- Boards: blank canvases with sticky notes, pens, shapes and pictures, shared with groups.
- Diagram and equation explainer: photo of a diagram, graph, circuit or handwritten equation,
  explained step by step with proper maths.
Limits: needs an internet connection; English only; each student has a daily AI allowance;
uses OpenAI models (gpt-5.4-mini); notes are private by database row-level security unless shared
with a group; no native mobile app; no offline mode; no LMS (Moodle/Classroom) import."""


# Real output from the app --------------------------------------------------------------------

DSA = "4bcef3f8-ab44-4d59-bfc4-783a0fe33f59"  # hamza's seeded Data Structures subject
SE = "8de4e558-c760-423b-ab99-8bd1e6f6d280"  # sara's Software Engineering subject (SRS, SDS)


def _clip(data: object, limit: int = 2500) -> str:
    text = data if isinstance(data, str) else json.dumps(data, ensure_ascii=False)
    return text if len(text) <= limit else text[:limit] + " ...(cut)"


async def _snapshot(api: str) -> str:
    """What a student would see on the main screens, read from the running app."""
    async with httpx.AsyncClient(base_url=api, timeout=120) as client:

        async def get(path: str, who: str = "hamza") -> object:
            response = await client.get(path, headers={"X-Dev-User": who})
            response.raise_for_status()
            return response.json()

        quizzes = await get(f"/quiz/quizzes?subject_id={DSA}")
        quiz = await get(f"/quiz/quizzes/{quizzes[0]['id']}") if quizzes else {}
        overview = await get("/mastery/overview")
        dsa = next((s for s in overview["subjects"] if s["subject_id"] == DSA), overview)
        nova = await client.post(
            "/assistant/command",
            headers={"X-Dev-User": "sara"},
            json={
                "message": "What are the main non-functional requirements of the system?",
                "now": datetime.now().strftime("%Y-%m-%dT%H:%M %a"),
                "subjects": [{"id": SE, "name": "Software Engineering"}],
                "current_subject_id": SE,
            },
        )
        nova.raise_for_status()
        answer = nova.json()
        sections = {
            "Dashboard": await get("/dashboard"),
            "A quiz (questions only)": quiz.get("questions", []),
            "My progress and mind map for Data Structures": dsa,
            "Exam predictions": await get(f"/exam-guess/predictions?subject_id={DSA}"),
            "Ollie answer to 'What are the main non-functional requirements of the system?'": {
                "reply": answer["reply"],
                "sources": answer.get("sources", []),
            },
        }
    return "\n\n".join(f"## {name}\n{_clip(data)}" for name, data in sections.items())


# Running it ----------------------------------------------------------------------------------


async def _ask(name: str, profile: str, snapshot: str) -> SurveyAnswer:
    return await llm.generate_structured(
        f"You are {name}, a university student user tester. {profile} Answer only as this "
        "person would, with concrete, critical and specific feedback. Do not be polite for "
        "the sake of it: point out real problems you would hit. You have only read the tour "
        "and seen the screens below: do not describe experiences you could not have had "
        "(lag, crashes, wrong answers you never saw). Say 'I worry that...' for concerns, and "
        "judge the real output shown (quiz questions, Ollie's answer and its sources...).",
        f"# The app\n{TOUR}\n\n# What you saw when you tried it\n{snapshot}\n\n"
        f"# Modules to rate (use these exact names)\n"
        + "\n".join(f"- {m}" for m in MODULES)
        + f"\n\n# Form\n{QUESTIONS}",
        SurveyAnswer,
        max_output_tokens=5000,
    )


SECTIONS = ("good", "bad", "add", "omit", "other")


async def _themes(answers: dict[str, SurveyAnswer]) -> Themes:
    listing = "\n\n".join(
        f"# {section}\n"
        + "\n".join(
            f"{name} #{i}: {item}"
            for name, a in answers.items()
            for i, item in enumerate(getattr(a, section), start=1)
        )
        for section in SECTIONS
    )
    return await llm.generate_structured(
        "Group these survey answers into themes, separately for each section (good, bad, add, "
        "omit, other). Merge answers that say the same thing. For each theme, cite as evidence "
        "every numbered answer in that section that states it (persona and its #number). "
        "Only cite answers that really say it. Then list the 5-8 changes that would matter "
        "most, most important first, each one sentence.",
        listing,
        Themes,
        max_output_tokens=8000,
    )


def _checked(
    section: str, group: list[Theme], answers: dict[str, SurveyAnswer]
) -> list[tuple[Theme, list[str]]]:
    """Each theme with the personas whose cited answers exist, most-raised first.

    The model is asked to cite answers by number, and each citation is checked here, so a
    theme's count is never just the model's word."""
    out = []
    for theme in group:
        names = [
            e.persona
            for e in theme.evidence
            if e.persona in answers
            and 1 <= e.answer_number <= len(getattr(answers[e.persona], section))
        ]
        names = list(dict.fromkeys(names))
        if names:
            out.append((theme, names))
    return sorted(out, key=lambda pair: -len(pair[1]))


def _report(answers: dict[str, SurveyAnswer], themes: Themes) -> str:
    profiles = dict(PERSONAS)
    out = [
        "# Feedback survey (simulated users)",
        "",
        f"> **These are AI personas, not real students.** {len(answers)} simulated students, "
        "each given a tour of the app and real output from it (dashboard, a quiz, the progress "
        "page and mind map, exam predictions and an Ollie answer), filled in the feedback form. "
        "Use this to find obvious gaps before asking real students; do not report it as user "
        "research.",
        "",
        f"Run on {datetime.now():%d %b %Y} with `app.scripts.persona_survey`.",
        "",
        "## Personas",
        "",
        *[f"- **{n}**: {profiles[n]}" for n in answers],
        "",
        "## Ratings (1-5, 0 = would not use)",
        "",
        "| Module | Average | Lowest | Highest | Would not use |",
        "|---|---:|---:|---:|---:|",
    ]
    for module in MODULES:
        scores = [r.score for a in answers.values() for r in a.ratings if r.module == module]
        used = [s for s in scores if s > 0]
        if not scores:
            continue
        avg = f"{statistics.mean(used):.1f}" if used else "-"
        low, high = (min(used), max(used)) if used else ("-", "-")
        out.append(f"| {module} | {avg} | {low} | {high} | {len(scores) - len(used)} |")
    recommend = [a.recommend for a in answers.values()]
    out += [
        "",
        f"**Would recommend (0-10):** average {statistics.mean(recommend):.1f}; "
        + ", ".join(f"{n} {a.recommend}" for n, a in answers.items()),
        "",
        "## What to do first",
        "",
        *[f"{i}. {p}" for i, p in enumerate(themes.priorities, start=1)],
    ]
    titles = ["Good", "Bad", "Things to add", "Things to omit", "Other suggestions"]
    for title, section in zip(titles, SECTIONS, strict=True):
        out += ["", f"## {title}", ""]
        out += [
            f"- **{t.theme}** ({len(names)}: {', '.join(names)}): {t.detail}"
            for t, names in _checked(section, getattr(themes, section), answers)
        ]
    out += ["", "## The one change each would make", ""]
    out += [f"- **{n}**: {a.top_change}" for n, a in answers.items()]
    out += ["", "## Lowest ratings, in their words", ""]
    low = sorted(
        ((r.score, n, r) for n, a in answers.items() for r in a.ratings if 0 < r.score <= 2),
        key=lambda x: x[0],
    )
    out += [f"- {n}, {r.module} ({r.score}/5): {r.why}" for _, n, r in low] or ["- None."]
    return "\n".join(out) + "\n"


async def _run(api: str, saved: dict | None) -> tuple[str, dict[str, SurveyAnswer], Themes]:
    if saved:
        answers = {n: SurveyAnswer(**a) for n, a in saved["answers"].items()}
        print(f"Regrouping {len(answers)} saved answers...")
        return saved["snapshot"], answers, await _themes(answers)
    print("Reading the app...")
    snapshot = await _snapshot(api)
    print(f"Asking {len(PERSONAS)} personas...")
    gate = asyncio.Semaphore(4)

    async def one(name: str, profile: str) -> tuple[str, SurveyAnswer]:
        async with gate:
            answer = await _ask(name, profile, snapshot)
            print(f"  {name}: recommend {answer.recommend}/10")
            return name, answer

    answers = dict(await asyncio.gather(*(one(n, p) for n, p in PERSONAS)))
    print("Grouping themes...")
    return snapshot, answers, await _themes(answers)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--url", default="http://127.0.0.1:8000/api")
    parser.add_argument("--out", default="eval/survey_results.md")
    parser.add_argument(
        "--regroup", action="store_true", help="reuse the answers saved next to --out"
    )
    args = parser.parse_args()
    out = Path(args.out)
    saved = json.loads(out.with_suffix(".json").read_text("utf-8")) if args.regroup else None
    snapshot, answers, themes = asyncio.run(_run(args.url, saved))

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(_report(answers, themes), encoding="utf-8")
    raw = {
        "simulated": True,
        "form": {"modules": MODULES, "questions": QUESTIONS},
        "personas": dict(PERSONAS),
        "snapshot": snapshot,
        "answers": {n: a.model_dump() for n, a in answers.items()},
        "themes": themes.model_dump(),
    }
    out.with_suffix(".json").write_text(json.dumps(raw, indent=2, ensure_ascii=False), "utf-8")
    print(f"Wrote {out} and {out.with_suffix('.json')}")


if __name__ == "__main__":
    main()
