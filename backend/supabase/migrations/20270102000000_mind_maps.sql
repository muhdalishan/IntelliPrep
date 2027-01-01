-- Mind maps a student makes from notes or a topic they pick, beside the map of the whole subject
-- (subject_outlines). Only adds. Safe to run more than once.

create table if not exists public.mind_maps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  -- What the student asked for, if they typed a topic.
  topic text check (char_length(topic) between 1 and 200),
  chapters jsonb not null
    check (jsonb_typeof(chapters) = 'array' and pg_column_size(chapters) < 64000),
  subtopics jsonb not null default '{}'
    check (jsonb_typeof(subtopics) = 'object' and pg_column_size(subtopics) < 64000),
  document_ids uuid[] not null,
  created_at timestamptz not null default now()
);
create index if not exists mind_maps_by_student on public.mind_maps (user_id, subject_id, created_at desc);
create index if not exists mind_maps_subject_id_idx on public.mind_maps (subject_id);

alter table public.mind_maps enable row level security;

drop policy if exists "Mind maps are readable by their owner" on public.mind_maps;
create policy "Mind maps are readable by their owner"
  on public.mind_maps for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Mind maps are added by their owner on subjects they can access" on public.mind_maps;
create policy "Mind maps are added by their owner on subjects they can access"
  on public.mind_maps for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));

drop policy if exists "Mind maps are removed by their owner" on public.mind_maps;
create policy "Mind maps are removed by their owner"
  on public.mind_maps for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.mind_maps from anon, authenticated;
grant select, insert, delete on public.mind_maps to authenticated;
