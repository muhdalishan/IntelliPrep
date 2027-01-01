-- Which subject a live call is about, so Nova searches the right notes during it, and what its
-- answers alone cost, which is compared with the least a call costs for its length.
-- Run after 20270101000000_ai_cost.sql. Safe to run more than once.
alter table public.live_sessions
  add column if not exists subject_id uuid references public.subjects (id) on delete set null,
  add column if not exists reported_micros bigint not null default 0 check (reported_micros >= 0);
create index if not exists live_sessions_subject_id_idx on public.live_sessions (subject_id);
