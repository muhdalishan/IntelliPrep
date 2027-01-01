# Setting up the outside services

IntelliPrep works without any of these. Each feature below switches on by itself as soon as its
key is in place, and until then the app says it isn't set up yet instead of breaking.

**Where keys go**

| Kind of key | Live site | On your computer |
|---|---|---|
| Backend keys (no `VITE_` prefix) | **Vercel** → backend project → **Settings** → **Environment Variables** | `backend/.env` |
| Website keys (start with `VITE_`) | **Vercel** → frontend project → **Settings** → **Environment Variables** | `frontend/.env.local` |

- New or changed keys only take effect after a redeploy: **Deployments** → latest → **⋯** → **Redeploy**.
- Never put a secret in a `VITE_` key: everything with that prefix is visible in the browser. Only the keys this guide says are "website keys" belong there.

---

## Deploying on Vercel

Import this repository twice, so the website and the API are separate projects.

**1. Backend project:** Root Directory `backend`, Framework Preset **FastAPI**, build settings left
as they are. Environment variables:

| Name | Value |
|---|---|
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | Supabase → **Connect** → **Transaction pooler** (port 6543), with the start changed to `postgresql+asyncpg://` |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role (secret) key; large uploads need it |
| `SIGNING_SECRET` | a long random value |
| `CRON_SECRET` | another long random value (letters and digits only) |
| `OPENAI_API_KEY` | your OpenAI key |
| `CORS_ORIGINS` | `["https://your-frontend.vercel.app"]` (brackets and quotes included, no `/` at the end) |

The direct database address (`db.….supabase.co`) uses IPv6, which Vercel can't reach: use the pooler.
`backend/vercel.json` runs the API in Singapore (`sin1`); change it if your Supabase project is
in another region.

**2. Frontend project:** Root Directory `frontend`, Framework Preset **Vite**. Set `VITE_API_URL` to
`https://your-backend.vercel.app/api`, plus `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

**3. Supabase → Authentication → URL Configuration:** set the Site URL to the frontend's address and
add `https://your-frontend.vercel.app/**` to the Redirect URLs.

**4. Reminders.** Vercel only runs the API while it's answering requests, so Supabase calls it on a
timer. In Supabase → **SQL Editor**, replace the address and `YOUR_CRON_SECRET` in both jobs, then run:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('intelliprep-reminders', '* * * * *', $$
  select net.http_post(
    url := 'https://your-backend.vercel.app/api/cron/reminders',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);

select cron.schedule('intelliprep-maintenance', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://your-backend.vercel.app/api/cron/maintenance',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb,
    timeout_milliseconds := 290000
  );
$$);
```

**Limits on Vercel**

- A request can run for 5 minutes, so a very long scanned document may finish indexing later.
- Live group connections restart every 5 minutes, which briefly interrupts a video meeting.
- Under load Vercel runs several copies of the API. Chat still arrives within a few seconds, but
  who's online, typing and the meeting's people list may miss someone.
- A whiteboard holding more than about 4 MB of pictures can't be saved.

---

## Checklist

- [ ] 0. Update the database (always do this first)
- [ ] 1. Video meetings: **Daily**
- [ ] 2. Ollie's voice and voice-note transcripts: **OpenAI** (no new key)
- [ ] 3. Emails: **Resend**
- [ ] 4. Error tracking: **Sentry**
- [ ] 5. Topic videos: **YouTube Data API**
- [ ] 6. Calendar: nothing to sign up for
- [ ] 7. Bot check on sign-up: **Cloudflare Turnstile**
- [ ] 8. Usage insights: **PostHog**
- [ ] 9. AI call tracing: **Langfuse**

---

## 0. Update the database

New features add tables and columns. Run every migration you haven't run yet (there are 29):

```powershell
cd backend
supabase db push
```

No Supabase CLI? Open Supabase → **SQL Editor**, then paste and run each file in
`backend/supabase/migrations/` that you haven't run yet, oldest first.

The two newest can be run any time: `20270102010000_task_tags.sql` (until then planner tags can't be saved) and `20270102020000_block_students.sql` (until then admins can't block anyone).

The three before it, `20270102000000_mind_maps.sql` (mind maps from picked notes), `20270101000000_ai_cost.sql` (the AI budget in US dollars) and
`20270101010000_live_subject.sql` (live calls with Ollie), must be in before you deploy this version
of the API. Without them, AI features and the admin panel stop working. They only add things, so
the version already running isn't affected.

---

## 1. Video meetings: Daily

**What you get:** the **Meet** button in study groups, with video, audio and screen sharing that
work on any network, for up to 12 people.
**Cost:** 10,000 free participant-minutes a month. A 1-hour call with 4 people uses 240.

1. Sign up at <https://dashboard.daily.co/signup> (free, no card needed).
2. Open **Developers** in the left menu and copy the **API key**.
3. Add it as a **backend key**: `DAILY_API_KEY` = the key.

**Check it:** open a study group in two browsers (or on your phone and laptop), press **Meet** →
**Start meeting** in one, then **Join** in the other. You should see and hear each other.

You don't need to create rooms; the app makes one private room per group by itself.

---

## 2. Ollie's voice and voice-note transcripts: OpenAI

**What you get:**
- **Ollie understands you better:** what you say after tapping the mic is transcribed by OpenAI. This works in every browser and handles Urdu and English mixed.
- **Ollie sounds natural:** replies are spoken in a natural voice.
- **Voice notes are written out:** each voice note in a group chat gets its text underneath, a few seconds after it's sent.

**Cost:** paid per use from your existing OpenAI balance (a fraction of a cent per short message).
It counts towards each student's daily AI budget like other AI features.

**Nothing to add:** it uses the `OPENAI_API_KEY` you already have. Optional backend keys:
`OPENAI_VOICE` (default `nova`; others: `alloy`, `coral`, `sage`, `shimmer`…),
`OPENAI_TRANSCRIBE_MODEL`, `OPENAI_SPEECH_MODEL`.

**Live calls with Ollie:** use the same key, last up to 10 minutes and count towards the daily
budget. Optional backend keys: `OPENAI_REALTIME_MODEL` (default `gpt-realtime-2.1-mini`, the
cheapest; add the price of any other to `backend/app/core/pricing.py`) and `OPENAI_REALTIME_VOICE`
(default `marin`).

**Check it:** open Ollie, tap the mic, say "Remind me to revise heaps tomorrow at 9", then pause.

---

## 3. Emails: Resend

**What you get:** reminder emails and the Sunday weekly summary, sent straight from the app.
**Cost:** free for 100 emails a day / 3,000 a month (sending pauses at the limit; no charge).

1. Sign up at <https://resend.com>.
2. **API Keys** → **Create API key** (permission: "Sending access") → copy it.
3. Add **backend keys**:
   - `RESEND_API_KEY` = the key
   - `EMAIL_FROM` = `IntelliPrep <onboarding@resend.dev>` for now
4. **To email any student (do this before real use):** Resend → **Domains** → **Add domain**, add
   the DNS records it shows at your domain provider, wait for "Verified", then change `EMAIL_FROM` to
   e.g. `IntelliPrep <reminders@yourdomain.com>`. Until a domain is verified, Resend only delivers
   to the email address you signed up with.

**Check it:** Settings → Notifications → turn on **Weekly progress email**; or set a reminder with
**Email** as the channel.

---

## 4. Error tracking: Sentry

**What you get:** an email with the exact error, page and browser whenever something breaks for a
student, on the website or the API. No names, emails or notes are sent.
**Cost:** free Developer plan (about 5,000 errors a month, 1 user). Students get more through the
GitHub Student Developer Pack.

1. Sign up at <https://sentry.io/signup/>.
2. **Create project** → platform **FastAPI** → name it `intelliprep-api` → copy the **DSN**.
   Add it as a **backend key**: `SENTRY_DSN`.
3. **Create project** again → platform **React** → name it `intelliprep-web` → copy its DSN.
   Add it as a **website key**: `VITE_SENTRY_DSN`. Redeploy the frontend.

**Check it:** Sentry → **Issues** shows errors as they happen (it's quiet when all is well).

---

## 5. Topic videos: YouTube Data API

**What you get:** a **Watch videos** button on each weak topic, and under summaries made from a
typed topic. It shows 4 short videos that play inside the app.
**Cost:** free. YouTube allows 10,000 units a day and each search uses 100, so about 100 new topics
a day. The app remembers each topic's videos for a day, so repeats cost nothing.

1. Open <https://console.cloud.google.com/> (any Google account) and create a project, e.g. "IntelliPrep".
2. **APIs & Services** → **Library** → search **YouTube Data API v3** → **Enable**.
3. **APIs & Services** → **Credentials** → **Create credentials** → **API key** → copy it.
4. On that key, choose **Edit** → **API restrictions** → **Restrict key** → tick only
   **YouTube Data API v3** → Save.
5. Add it as a **backend key**: `YOUTUBE_API_KEY`.

**Check it:** a subject → **Weak topics** → **Watch videos**.

---

## 6. Calendar: nothing to sign up for

**What you get:** Settings → **Calendar** → **Make my calendar link** puts exam dates, weekly class
times and reminders into Google Calendar (one click), Apple Calendar or Outlook. It uses the
standard calendar-subscription format, so no Google key or Google sign-in is needed.

Optional **backend key**: `PUBLIC_API_URL` = your API's address including `/api`, e.g.
`https://your-backend.vercel.app/api`. The app works this out by itself; set it only if
calendar links show the wrong address.

Google refreshes subscribed calendars every few hours, so a new reminder can take a while to appear there.

---

## 7. Bot check on sign-up: Cloudflare Turnstile

**What you get:** stops bots from creating fake accounts and using up your AI budget. Usually
invisible; real students only see a checkbox when Cloudflare isn't sure.
**Cost:** free.

Do **both** halves, website and Supabase, together. If only Supabase has it switched on,
nobody can sign in.

1. Sign up at <https://dash.cloudflare.com/sign-up> → **Turnstile** in the left menu → **Add widget**.
2. Name it "IntelliPrep". Under **Hostnames** add your website's domain (e.g. `intelliprep.vercel.app`)
   and `localhost`. Widget mode: **Managed**. Create it.
3. Copy the **Site key** → add as a **website key**: `VITE_TURNSTILE_SITE_KEY`. Redeploy the frontend.
4. Copy the **Secret key** → Supabase → **Authentication** → **Attack Protection** (also called
   "Bot and Abuse Protection") → turn on **CAPTCHA protection** → provider **Turnstile** → paste the
   secret → Save.

**Check it:** sign out, then sign in again on the live site. It should work as before.

---

## 8. Usage insights: PostHog

**What you get:** see which features students use and which pages they visit (useful for your FYP
report). Visitors are anonymous: no names or emails, all text on screen is masked, there are no
session recordings, and browsers with "Do Not Track" are skipped.
**Cost:** free up to 1 million events a month.

1. Sign up at <https://posthog.com> and pick **US** or **EU** cloud.
2. **Project settings** → copy the **Project API key**.
3. Add **website keys**:
   - `VITE_POSTHOG_KEY` = the key
   - `VITE_POSTHOG_HOST` = `https://us.i.posthog.com` (or `https://eu.i.posthog.com` for EU)
4. Redeploy the frontend.

**Check it:** PostHog → **Activity** shows page views within a minute of opening the site.

---

## Earlier keys (if you haven't added them yet)

| Feature | Backend keys | Where to get them |
|---|---|---|
| Files in Supabase Storage, account deletion | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → `service_role` |
| Browser push reminders | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `npx web-push generate-vapid-keys`; subject `mailto:you@example.com` |
| SMS and WhatsApp reminders | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM`, `TWILIO_WHATSAPP_FROM` | <https://console.twilio.com> |
| Telegram reminders | `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, `TELEGRAM_BOT_USERNAME` | your n8n workflow and a bot from @BotFather |
| Google sign-in | (none) | Supabase → Authentication → Providers → Google |

`TURN_URLS`, `TURN_USERNAME` and `TURN_CREDENTIAL` are no longer used (Daily replaced them). You
can delete them from the backend project.

---

## Demo account

To show the app with data already in it (subjects, a class timetable, flashcards due today,
a finished quiz with weak topics, past papers with ranked topics, a summary and reminders):

1. Sign up in the app with the account you'll use for the demo.
2. From `backend`, with `DATABASE_URL` pointing at the live database:

   ```
   uv run python -m app.scripts.seed_demo --email <demo account email>
   ```

   On your own machine with `DATABASE_URL=local`, use `--dev ali` instead.

It replaces that account's subjects and reminders each time it runs, so use it only on the demo
account. It makes no AI calls. Upload a lecture PDF or slide deck afterwards if you want
**Ask your notes** to have something to search.

---

## 9. AI call tracing: Langfuse

**What you get:** a list of every AI call the app makes (quizzes, summaries, Ollie, search), with
the model, how long it took, the tokens it used and any error. Useful for cost and speed numbers in
the report. By default no notes, questions or answers are sent, only those numbers.
**Cost:** free Hobby plan (50,000 events a month).

1. Sign up at <https://cloud.langfuse.com> and create a project called `intelliprep`.
2. **Settings → API keys → Create** and copy both keys.
   Add them as **backend keys**: `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY`.
   (For the US region also set `LANGFUSE_HOST=https://us.cloud.langfuse.com`.)

**Check it:** make a quiz in the app, then open Langfuse → **Tracing**: a `QuestionSet` trace
shows up within a few seconds.

