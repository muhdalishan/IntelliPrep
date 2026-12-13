"""Load test: several students using the app at once, for the report (IP-132).

Each virtual student loops through what a student does when opening the app (dashboard,
subjects, progress, due flashcards, quizzes, documents, reminders...), with a short think time
between requests, for the given duration. It reports throughput, errors and response times
(median, 95th and 99th percentile) per endpoint.

    uv run python -m app.scripts.load_test                       # local API, 10 students, 60 s
    uv run python -m app.scripts.load_test --users 25 --seconds 120 --out eval/load.md
    uv run python -m app.scripts.load_test --url https://intelliprep-api.onrender.com/api \\
        --token <a student's access token>

Locally, students take turns as the test students (ali, sara, hamza) through the X-Dev-User
header. Against a deployed API, pass a real access token (every virtual student uses it). It only
reads, so it makes no AI calls and changes no data. Written in Python rather than k6 so it runs
with what the project already installs.
"""

import argparse
import asyncio
import random
import statistics
import time
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

import httpx

DEV_STUDENTS = ("ali", "sara", "hamza")


@dataclass
class Stats:
    times: dict[str, list[float]] = field(default_factory=lambda: defaultdict(list))
    errors: dict[str, int] = field(default_factory=lambda: defaultdict(int))
    statuses: dict[int, int] = field(default_factory=lambda: defaultdict(int))

    def add(self, name: str, seconds: float, status: int) -> None:
        self.times[name].append(seconds)
        self.statuses[status] += 1
        if status >= 400:
            self.errors[name] += 1


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    k = (len(ordered) - 1) * p
    low = int(k)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (k - low)


def routes(subject_ids: list[str]) -> list[tuple[str, str]]:
    """(name, path) for one pass of a student opening the app."""
    out = [
        ("me", "/auth/me"),
        ("dashboard", "/dashboard"),
        ("subjects", "/workspace/subjects"),
        ("progress", "/mastery/overview"),
        ("due cards", "/flashcards/due"),
        ("reminders", "/notifications/reminders"),
        ("inbox", "/notifications/inbox"),
        ("tasks", "/workspace/tasks"),
        ("groups", "/groups"),
    ]
    if subject_ids:
        sid = random.choice(subject_ids)  # noqa: S311 - load pattern, not security
        out += [
            ("documents", f"/documents?subject_id={sid}"),
            ("quizzes", f"/quiz/quizzes?subject_id={sid}"),
            ("weak topics", f"/quiz/weak-topics?subject_id={sid}"),
            ("decks", f"/flashcards/decks?subject_id={sid}"),
            ("subject progress", f"/mastery/overview?subject_id={sid}"),
        ]
    return out


async def student(
    n: int, client: httpx.AsyncClient, headers: dict[str, str], until: float, stats: Stats
) -> None:
    subjects: list[str] = []
    started = time.perf_counter()
    try:
        response = await client.get("/workspace/subjects", headers=headers)
        status = response.status_code
        subjects = [s["id"] for s in response.json()] if status == 200 else []
    except (httpx.HTTPError, ValueError):
        status = 599
    stats.add("subjects", time.perf_counter() - started, status)
    while time.monotonic() < until:
        for name, path in routes(subjects):
            if time.monotonic() >= until:
                return
            started = time.perf_counter()
            try:
                status = (await client.get(path, headers=headers)).status_code
            except httpx.HTTPError:
                status = 599
            stats.add(name, time.perf_counter() - started, status)
            await asyncio.sleep(random.uniform(0.2, 0.8))  # noqa: S311 - think time


async def run(url: str, users: int, seconds: int, token: str | None) -> tuple[Stats, float]:
    stats = Stats()
    limits = httpx.Limits(max_connections=users * 2)
    async with httpx.AsyncClient(base_url=url, timeout=30, limits=limits) as client:
        started = time.monotonic()
        until = started + seconds
        tasks = []
        for n in range(users):
            headers = (
                {"Authorization": f"Bearer {token}"}
                if token
                else {"X-Dev-User": DEV_STUDENTS[n % len(DEV_STUDENTS)]}
            )
            tasks.append(student(n, client, headers, until, stats))
        await asyncio.gather(*tasks)
        return stats, time.monotonic() - started


def report(stats: Stats, elapsed: float, users: int, url: str) -> str:
    total = sum(len(v) for v in stats.times.values())
    errors = sum(stats.errors.values())
    every = [t for v in stats.times.values() for t in v]
    lines = [
        f"# Load test: {users} students for {elapsed:.0f} s",
        "",
        f"Target: `{url}`. Each student opens the app's main pages in a loop with 0.2-0.8 s "
        "between requests (read-only, no AI calls).",
        "",
        f"- Requests: **{total}** ({total / elapsed:.1f} per second)",
        f"- Errors: **{errors}** ({(errors / total * 100) if total else 0:.2f}%)",
        f"- Response time: median **{statistics.median(every) * 1000:.0f} ms**, "
        f"95th percentile **{percentile(every, 0.95) * 1000:.0f} ms**, "
        f"99th **{percentile(every, 0.99) * 1000:.0f} ms**, slowest "
        f"{max(every) * 1000:.0f} ms"
        if every
        else "- No responses.",
        f"- Status codes: {', '.join(f'{k}: {v}' for k, v in sorted(stats.statuses.items()))}",
        "",
        "| Endpoint | Requests | Errors | Median ms | p95 ms | p99 ms |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for name, values in sorted(stats.times.items(), key=lambda kv: -percentile(kv[1], 0.95)):
        lines.append(
            f"| {name} | {len(values)} | {stats.errors.get(name, 0)} | "
            f"{statistics.median(values) * 1000:.0f} | {percentile(values, 0.95) * 1000:.0f} | "
            f"{percentile(values, 0.99) * 1000:.0f} |"
        )
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--url", default="http://127.0.0.1:8000/api", help="API base URL")
    parser.add_argument("--users", type=int, default=10, help="students at once (default 10)")
    parser.add_argument("--seconds", type=int, default=60, help="how long (default 60)")
    parser.add_argument("--token", help="a student's access token (for a deployed API)")
    parser.add_argument("--out", type=Path, help="also save the report as Markdown")
    args = parser.parse_args()
    stats, elapsed = asyncio.run(run(args.url, args.users, args.seconds, args.token))
    text = report(stats, elapsed, args.users, args.url)
    print(text)
    if args.out:
        args.out.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
