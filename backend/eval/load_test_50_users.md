# Load test: 50 students for 61 s

Target: `http://127.0.0.1:8000/api`. Each student opens the app's main pages in a loop with 0.2-0.8 s between requests (read-only, no AI calls).

- Requests: **5877** (96.8 per second)
- Errors: **0** (0.00%)
- Response time: median **14 ms**, 95th percentile **72 ms**, 99th **121 ms**, slowest 264 ms
- Status codes: 200: 5877

| Endpoint | Requests | Errors | Median ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|
| subjects | 483 | 0 | 14 | 166 | 231 |
| progress | 427 | 0 | 21 | 88 | 109 |
| dashboard | 438 | 0 | 23 | 81 | 115 |
| subject progress | 397 | 0 | 15 | 80 | 115 |
| me | 443 | 0 | 12 | 75 | 128 |
| documents | 406 | 0 | 13 | 67 | 97 |
| due cards | 422 | 0 | 15 | 65 | 88 |
| tasks | 412 | 0 | 13 | 62 | 87 |
| reminders | 420 | 0 | 11 | 60 | 85 |
| groups | 408 | 0 | 12 | 60 | 89 |
| weak topics | 403 | 0 | 12 | 59 | 84 |
| decks | 400 | 0 | 12 | 57 | 80 |
| quizzes | 403 | 0 | 11 | 53 | 70 |
| inbox | 415 | 0 | 12 | 48 | 73 |
