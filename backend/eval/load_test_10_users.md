# Load test: 10 students for 61 s

Target: `http://127.0.0.1:8000/api`. Each student opens the app's main pages in a loop with 0.2-0.8 s between requests (read-only, no AI calls).

- Requests: **1177** (19.4 per second)
- Errors: **0** (0.00%)
- Response time: median **10 ms**, 95th percentile **25 ms**, 99th **31 ms**, slowest 84 ms
- Status codes: 200: 1177

| Endpoint | Requests | Errors | Median ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|
| subjects | 98 | 0 | 11 | 57 | 80 |
| dashboard | 88 | 0 | 15 | 30 | 36 |
| progress | 88 | 0 | 17 | 29 | 31 |
| subject progress | 79 | 0 | 12 | 25 | 31 |
| decks | 79 | 0 | 9 | 23 | 26 |
| reminders | 85 | 0 | 8 | 22 | 24 |
| quizzes | 80 | 0 | 10 | 21 | 23 |
| tasks | 81 | 0 | 10 | 21 | 22 |
| documents | 81 | 0 | 10 | 21 | 22 |
| groups | 81 | 0 | 9 | 21 | 24 |
| due cards | 87 | 0 | 9 | 21 | 23 |
| inbox | 82 | 0 | 9 | 21 | 22 |
| weak topics | 79 | 0 | 9 | 20 | 22 |
| me | 89 | 0 | 8 | 19 | 22 |
