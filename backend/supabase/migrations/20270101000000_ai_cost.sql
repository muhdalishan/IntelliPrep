-- What the AI costs, in micro-dollars (1 US dollar = 1,000,000), and the daily budget in money.
-- Only adds: the token columns stay, so the version of the API before this one keeps working.
-- Use from before this has no cost recorded, so it stays 0. Safe to run more than once.

alter table public.ai_usage
  add column if not exists cost_micros bigint not null default 0 check (cost_micros >= 0);

-- The same use split by feature and model, for the admin panel. Written only by the server.
create table if not exists public.ai_usage_detail (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  feature text not null,
  model text not null,
  tokens bigint not null default 0 check (tokens >= 0),
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  requests integer not null default 0 check (requests >= 0),
  seconds bigint not null default 0 check (seconds >= 0),
  primary key (user_id, day, feature, model)
);
create index if not exists ai_usage_detail_day_idx on public.ai_usage_detail (day);

-- The existing row gets the default too. Empty means AI_DAILY_BUDGET_USD from the server.
alter table public.ai_settings
  add column if not exists daily_micros bigint default 500000 check (daily_micros >= 0);

-- Amounts admins already handed out, at the old default's worth: 300,000 tokens = $0.50. Only the
-- first time: a second run must not undo what was given or spent in money since.
do $$ begin
  if not exists (
    select from information_schema.columns
    where table_schema = 'public' and table_name = 'ai_credits' and column_name = 'bonus_micros'
  ) then
    alter table public.ai_credits
      add column daily_micros bigint check (daily_micros >= 0),
      add column bonus_micros bigint not null default 0 check (bonus_micros >= 0);
    update public.ai_credits set
      daily_micros = round(daily_tokens * 5 / 3.0),
      bonus_micros = round(bonus_tokens * 5 / 3.0);
  end if;
end $$;

-- Live voice calls with Nova. Only the server reads or writes these.
create table if not exists public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  call_id text,
  model text not null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  tokens bigint not null default 0 check (tokens >= 0),
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  -- Responses already billed, so a repeated report isn't billed twice.
  seen_responses text[] not null default '{}'
);
create index if not exists live_sessions_user_id_idx on public.live_sessions (user_id, started_at desc);
create index if not exists live_sessions_open_idx on public.live_sessions (last_seen_at) where ended_at is null;

alter table public.ai_usage_detail enable row level security;
alter table public.live_sessions enable row level security;

drop policy if exists "AI usage detail is readable by its owner" on public.ai_usage_detail;
create policy "AI usage detail is readable by its owner"
  on public.ai_usage_detail for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.ai_usage_detail, public.live_sessions from anon, authenticated;
grant select on public.ai_usage_detail to authenticated;
