-- Admins, and the AI credits they hand out. 1 credit is 1,000 AI tokens; the tables keep tokens.
-- Students can't read or write any of these: only the server does, after checking for an admin.

create table public.app_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- One row for the whole app. Empty daily_tokens means AI_DAILY_TOKEN_BUDGET from the server.
create table public.ai_settings (
  only_row boolean primary key default true check (only_row),
  daily_tokens bigint check (daily_tokens >= 0),
  updated_at timestamptz not null default now()
);
insert into public.ai_settings default values;

-- A student without a row gets the default daily amount.
create table public.ai_credits (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  daily_tokens bigint check (daily_tokens >= 0),
  -- Used after the daily amount runs out; doesn't expire.
  bonus_tokens bigint not null default 0 check (bonus_tokens >= 0),
  paused boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles (id) on delete set null,
  user_id uuid references public.profiles (id) on delete set null,
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index admin_log_user_id_idx on public.admin_log (user_id, created_at desc);
create index ai_usage_day_idx on public.ai_usage (day);

alter table public.app_admins enable row level security;
alter table public.ai_settings enable row level security;
alter table public.ai_credits enable row level security;
alter table public.admin_log enable row level security;
revoke all on public.app_admins, public.ai_settings, public.ai_credits, public.admin_log
  from anon, authenticated;
