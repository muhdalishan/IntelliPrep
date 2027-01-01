# IntelliPrep AI

Exam preparation from your own notes. Upload lecture PDFs, slide decks, lecture
recordings and past papers (scanned ones too), and
IntelliPrep turns them into mind maps, summaries, flashcards with spaced repetition, quizzes, adaptive mock
exams and likely exam topics. Every answer is tracked by topic and chapter, so the app learns where
you're strong and where you're weak: the My progress page shows your readiness and a study pathway,
and the next quizzes and papers focus on your weak points. Study alone or with classmates in group chats,
with video meetings and screen sharing, and with Ollie, an assistant you can type or talk to that answers from your own notes. Reminders reach
you in the app, by browser push, email, Telegram, SMS or WhatsApp.

## Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS (`frontend/`)
- **Backend:** FastAPI, SQLAlchemy (async), Python 3.12 (`backend/`)
- **Database and auth:** Supabase (Postgres with row-level security, pgvector, Supabase Auth)
- **AI:** OpenAI (generation and embeddings)
- **Hosting:** Vercel, as two projects from this repository (`frontend/` and `backend/`)

## Repository

```
backend/
  app/                 API, one package per feature (app/modules/*)
  supabase/migrations/ Database schema, applied in filename order
  tests/               pytest suite (database tests use an embedded Postgres)
  Dockerfile
frontend/
  pages/, components/, services/, hooks/
  vercel.json          Vercel settings (backend/ has its own)
render.yaml, frontend/netlify.toml   Alternative hosting: Render for the API, Netlify for the site
```

## Run locally

Backend (needs [uv](https://docs.astral.sh/uv/)):

```bash
cd backend
cp .env.example .env        # set ENVIRONMENT=local, DATABASE_URL=local and OPENAI_API_KEY
uv sync
uv run uvicorn app.main:app --reload
```

Frontend:

```bash
cd frontend
npm install
npm run dev                 # http://localhost:3001
```

`DATABASE_URL=local` runs a private Postgres on your machine, so no Supabase project is needed for
development. Without `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, sign-in runs in a local test
mode.

## Tests

```bash
cd backend && uv run ruff check . && uv run pytest
cd frontend && npm run typecheck && npm run build
```

CI runs both on every pull request.

## Configuration

| Where | Variables |
|---|---|
| API (`backend/.env`, Vercel backend project) | `ENVIRONMENT`, `DATABASE_URL`, `SUPABASE_URL`, `CORS_ORIGINS`, `SIGNING_SECRET`, `OPENAI_API_KEY`; `SUPABASE_SERVICE_ROLE_KEY` (files in Storage, account deletion; required on Vercel); `CRON_SECRET` (reminders on Vercel); optional `AI_REQUESTS_PER_MINUTE`, `AI_DAILY_BUDGET_USD`, `OPENAI_REALTIME_MODEL`, `OPENAI_REALTIME_VOICE`, `OCR_MAX_PAGES`, `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, `TELEGRAM_BOT_USERNAME`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM`, `TWILIO_WHATSAPP_FROM`, `DAILY_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `SENTRY_DSN`, `YOUTUBE_API_KEY`, `PUBLIC_API_URL` |
| Website (`frontend/.env.local`, Vercel frontend project) | `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; optional `VITE_SENTRY_DSN`, `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST`, `VITE_TURNSTILE_SITE_KEY` |

Step-by-step setup for every outside service (what to sign up for, which key goes where) is in
[SETUP.md](SETUP.md).

In production the API refuses to start if a required setting is missing and says which one.
Optional channels (push, SMS, WhatsApp, Telegram, email) appear in the app only when their
settings are present.

## License

Final Year Project, BS Computer Science, University of Central Punjab. All rights reserved.
