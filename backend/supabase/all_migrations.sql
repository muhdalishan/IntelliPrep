-- IntelliPrep: the whole database in one file, for a NEW Supabase project.
-- Paste all of it into Supabase > SQL Editor and press Run, once.
-- It is every file in supabase/migrations, oldest first. If anything fails, nothing is changed.
-- Already ran the older files on this project? Run only the ones you haven't, from migrations/.

begin;

do $$ begin
  if to_regclass('public.profiles') is not null then
    raise exception 'This project already has the IntelliPrep tables. Run only the newer files in supabase/migrations.';
  end if;
end $$;

-- Signed-in students may use the tables; each table's own rules decide which rows they see.
grant usage on schema public to authenticated;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;


-- ==================== 20261102000000_profiles_and_subjects.sql ====================

-- profiles (one per account) and subjects, with row-level security.
-- Every table: RLS on, policies scoped to (select auth.uid()). The backend queries as the
-- `authenticated` role with the caller's JWT claims (app/db/session.py), so these policies
-- apply to every API request.

-- Keeps updated_at current on any table that has the column.
create function public.set_updated_at() returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Profiles ------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  notification_channel text not null default 'none'
    check (notification_channel in ('none', 'telegram', 'whatsapp')),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are readable by their owner"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Profiles are editable by their owner"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No insert or delete policy: rows are created by the trigger below and removed with the account.

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create the profile when Supabase Auth creates the user. full_name comes from the
-- sign-up form's user metadata.
create function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Subjects ------------------------------------------------------------------

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  instructor text,
  credits smallint check (credits between 1 and 6),
  color text,
  exam_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index subjects_user_id_idx on public.subjects (user_id);

alter table public.subjects enable row level security;

create policy "Subjects are readable by their owner"
  on public.subjects for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Subjects are created by their owner"
  on public.subjects for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Subjects are editable by their owner"
  on public.subjects for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Subjects are deletable by their owner"
  on public.subjects for delete to authenticated
  using ((select auth.uid()) = user_id);

create trigger subjects_set_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

-- Weekly class times for a subject (the timetable in the workspace).
create table public.class_slots (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  time_label text not null,
  room text,
  created_at timestamptz not null default now()
);

create index class_slots_subject_id_idx on public.class_slots (subject_id);

alter table public.class_slots enable row level security;

create policy "Class slots are readable by their owner"
  on public.class_slots for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Class slots are created by their owner on their own subjects"
  on public.class_slots for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.subjects s where s.id = subject_id and s.user_id = (select auth.uid()))
  );

create policy "Class slots are deletable by their owner"
  on public.class_slots for delete to authenticated
  using ((select auth.uid()) = user_id);


-- ==================== 20261102010000_flashcards.sql ====================

-- flashcards with SM-2 scheduling, and the review log that drives streaks.
-- Depends on 20261102000000_profiles_and_subjects.sql (subjects, set_updated_at).

create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  term text not null,
  definition text not null,
  -- SM-2 state (app/modules/flashcards/sm2.py)
  ease_factor real not null default 2.5 check (ease_factor >= 1.3),
  interval_days integer not null default 1 check (interval_days >= 1),
  repetitions integer not null default 0 check (repetitions >= 0),
  next_review date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index flashcards_due_idx on public.flashcards (user_id, next_review);
create index flashcards_subject_id_idx on public.flashcards (subject_id);

alter table public.flashcards enable row level security;

create policy "Flashcards are readable by their owner"
  on public.flashcards for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Flashcards are created by their owner on their own subjects"
  on public.flashcards for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.subjects s where s.id = subject_id and s.user_id = (select auth.uid()))
  );

create policy "Flashcards are editable by their owner"
  on public.flashcards for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Flashcards are deletable by their owner"
  on public.flashcards for delete to authenticated
  using ((select auth.uid()) = user_id);

create trigger flashcards_set_updated_at
  before update on public.flashcards
  for each row execute function public.set_updated_at();

-- One row per rating. Streaks are computed from distinct review days.
create table public.flashcard_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  flashcard_id uuid not null references public.flashcards (id) on delete cascade,
  rating text not null check (rating in ('again', 'hard', 'good', 'easy')),
  reviewed_on date not null default current_date,
  reviewed_at timestamptz not null default now()
);

create index flashcard_reviews_user_day_idx on public.flashcard_reviews (user_id, reviewed_on);

alter table public.flashcard_reviews enable row level security;

create policy "Reviews are readable by their owner"
  on public.flashcard_reviews for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Reviews are recorded by their owner on their own cards"
  on public.flashcard_reviews for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.flashcards f where f.id = flashcard_id and f.user_id = (select auth.uid()))
  );


-- ==================== 20261102020000_documents_and_chunks.sql ====================

-- uploaded documents and their chunks, with embeddings in pgvector.
-- Depends on 20261102000000_profiles_and_subjects.sql (subjects, set_updated_at).

create extension if not exists vector with schema extensions;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  filename text not null,
  storage_path text not null unique,
  format text not null check (format in ('pdf', 'image', 'pptx', 'audio', 'text')),
  kind text not null default 'notes' check (kind in ('notes', 'past_paper')),
  status text not null default 'uploaded'
    check (status in ('uploaded', 'processing', 'completed', 'failed')),
  failure_reason text,
  page_count integer,
  empty_pages integer[] not null default '{}',
  chunk_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index documents_subject_id_idx on public.documents (subject_id);

alter table public.documents enable row level security;

create policy "Documents are readable by their owner"
  on public.documents for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Documents are created by their owner on their own subjects"
  on public.documents for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.subjects s where s.id = subject_id and s.user_id = (select auth.uid()))
  );

create policy "Documents are deletable by their owner"
  on public.documents for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Status, counts and failure reasons are written by the ingestion worker (service role), not by users.

create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  page_start integer not null,
  page_end integer not null,
  token_estimate integer not null,
  -- voyage-3.5 embeddings (1024 dimensions)
  embedding extensions.vector(1024),
  -- Full-text side of hybrid search
  content_tsv tsvector generated always as (to_tsvector('english', content)) stored,
  created_at timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create index document_chunks_user_subject_idx on public.document_chunks (user_id, subject_id);
create index document_chunks_embedding_idx on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);
create index document_chunks_tsv_idx on public.document_chunks using gin (content_tsv);

alter table public.document_chunks enable row level security;

-- Students can only ever read their own chunks; chunks are written by the ingestion worker.
create policy "Chunks are readable by their owner"
  on public.document_chunks for select to authenticated
  using ((select auth.uid()) = user_id);


-- ==================== 20261102030000_past_papers_and_predictions.sql ====================

-- past papers, their extracted questions, and ranked topic predictions.
-- Depends on 20261102000000_profiles_and_subjects.sql and 20261102020000_documents_and_chunks.sql.

create table public.past_papers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  document_id uuid references public.documents (id) on delete set null,
  exam text not null default 'final' check (exam in ('mid', 'final', 'quiz', 'other')),
  year smallint not null check (year between 1990 and 2100),
  created_at timestamptz not null default now(),
  unique (subject_id, exam, year)
);

alter table public.past_papers enable row level security;

create policy "Past papers are readable by their owner"
  on public.past_papers for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Past papers are created by their owner on their own subjects"
  on public.past_papers for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.subjects s where s.id = subject_id and s.user_id = (select auth.uid()))
  );

create policy "Past papers are deletable by their owner"
  on public.past_papers for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.past_paper_questions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.past_papers (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_number text,
  question_text text not null,
  marks smallint,
  embedding extensions.vector(1024),
  created_at timestamptz not null default now()
);

create index past_paper_questions_paper_id_idx on public.past_paper_questions (paper_id);

alter table public.past_paper_questions enable row level security;

-- Questions are extracted by the worker; students read their own.
create policy "Past paper questions are readable by their owner"
  on public.past_paper_questions for select to authenticated
  using ((select auth.uid()) = user_id);

-- Latest prediction run per subject; replaced on each run.
create table public.exam_predictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  rank smallint not null,
  topic_name text not null,
  confidence real not null check (confidence between 0 and 1),
  frequency real not null check (frequency between 0 and 1),
  years smallint[] not null,
  question_ids uuid[] not null,
  created_at timestamptz not null default now(),
  unique (subject_id, rank)
);

alter table public.exam_predictions enable row level security;

create policy "Predictions are readable by their owner"
  on public.exam_predictions for select to authenticated
  using ((select auth.uid()) = user_id);


-- ==================== 20261103000000_study_groups.sql ====================

-- study groups. Students create or join a group with an invite code and share one or
-- many of their subjects into it. Every member can then read the shared subject, its documents and
-- chunks, and edit its shared planner and board together. Flashcards and reminders stay personal.

create table public.study_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.study_groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('lead', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_id_idx on public.group_members (user_id);

create table public.group_subjects (
  group_id uuid not null references public.study_groups (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  shared_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (group_id, subject_id)
);

create index group_subjects_subject_id_idx on public.group_subjects (subject_id);

create table public.group_messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.study_groups (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index group_messages_group_created_idx on public.group_messages (group_id, created_at);

-- Membership checks run as the table owner so policies can use them without recursing into RLS.

create function public.is_group_member(gid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m where m.group_id = gid and m.user_id = (select auth.uid())
  );
$$;

create function public.is_group_lead(gid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = gid and m.user_id = (select auth.uid()) and m.role = 'lead'
  );
$$;

create function public.group_has_members(gid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.group_members m where m.group_id = gid);
$$;

-- True for the subject's owner and for members of any group the subject is shared with.
create function public.can_access_subject(sid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.subjects s where s.id = sid and s.user_id = (select auth.uid()))
      or exists (
        select 1
        from public.group_subjects gs
        join public.group_members m on m.group_id = gs.group_id
        where gs.subject_id = sid and m.user_id = (select auth.uid())
      );
$$;

-- The creator of a group is its lead.
create function public.add_group_creator() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.group_members (group_id, user_id, role) values (new.id, new.created_by, 'lead');
  return new;
end;
$$;

create trigger study_groups_add_creator
  after insert on public.study_groups
  for each row execute function public.add_group_creator();

-- Joining needs the invite code; non-members can't read groups, so this runs as the owner.
create function public.join_group(code text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  gid uuid;
begin
  select id into gid from public.study_groups where invite_code = upper(trim(code));
  if gid is null then
    raise exception 'No group has that invite code' using errcode = 'P0002';
  end if;
  insert into public.group_members (group_id, user_id) values (gid, (select auth.uid()))
  on conflict do nothing;
  return gid;
end;
$$;

-- Leaving: the last member's departure deletes the group; a group never stays without a lead.
create function public.leave_group(gid uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.group_members where group_id = gid and user_id = (select auth.uid());
  if not exists (select 1 from public.group_members where group_id = gid) then
    delete from public.study_groups where id = gid;
  elsif not exists (select 1 from public.group_members where group_id = gid and role = 'lead') then
    update public.group_members set role = 'lead'
    where group_id = gid
      and user_id = (select user_id from public.group_members where group_id = gid order by joined_at limit 1);
  end if;
end;
$$;

-- Members see each other's name and avatar, never email or settings.
create function public.group_member_list(gid uuid)
returns table (user_id uuid, full_name text, avatar_url text, role text, joined_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, p.full_name, p.avatar_url, m.role, m.joined_at
  from public.group_members m
  join public.profiles p on p.id = m.user_id
  where m.group_id = gid and public.is_group_member(gid)
  order by m.joined_at;
$$;

revoke execute on function public.join_group(text), public.leave_group(uuid), public.group_member_list(uuid)
  from public, anon;
grant execute on function public.join_group(text), public.leave_group(uuid), public.group_member_list(uuid)
  to authenticated;

-- Policies ------------------------------------------------------------------

alter table public.study_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_subjects enable row level security;
alter table public.group_messages enable row level security;

-- The creator clause only covers the instant between insert and the lead trigger (so
-- `insert ... returning` works); once anyone is a member, membership alone decides.
create policy "Groups are readable by their members"
  on public.study_groups for select to authenticated
  using (
    public.is_group_member(id)
    or (created_by = (select auth.uid()) and not public.group_has_members(id))
  );
create policy "Anyone signed in can create a group"
  on public.study_groups for insert to authenticated with check ((select auth.uid()) = created_by);
create policy "Leads can rename their group"
  on public.study_groups for update to authenticated
  using (public.is_group_lead(id)) with check (public.is_group_lead(id));
create policy "Leads can delete their group"
  on public.study_groups for delete to authenticated using (public.is_group_lead(id));

create policy "Members can see who is in their group"
  on public.group_members for select to authenticated using (public.is_group_member(group_id));
create policy "Leads can remove members"
  on public.group_members for delete to authenticated
  using (public.is_group_lead(group_id) and user_id <> (select auth.uid()));
-- Joining goes through join_group(), leaving through leave_group().

create policy "Members can see the group's subjects"
  on public.group_subjects for select to authenticated using (public.is_group_member(group_id));
create policy "Members can share their own subjects into the group"
  on public.group_subjects for insert to authenticated
  with check (
    public.is_group_member(group_id)
    and shared_by = (select auth.uid())
    and exists (select 1 from public.subjects s where s.id = subject_id and s.user_id = (select auth.uid()))
  );
create policy "The sharer or a lead can unshare a subject"
  on public.group_subjects for delete to authenticated
  using (shared_by = (select auth.uid()) or public.is_group_lead(group_id));

create policy "Members can read the group chat"
  on public.group_messages for select to authenticated using (public.is_group_member(group_id));
create policy "Members can post in the group chat"
  on public.group_messages for insert to authenticated
  with check (public.is_group_member(group_id) and user_id = (select auth.uid()));
create policy "Authors can delete their messages"
  on public.group_messages for delete to authenticated using (user_id = (select auth.uid()));

-- Shared subjects are readable by group members (adds to the owner-only policies).

create policy "Shared subjects are readable by group members"
  on public.subjects for select to authenticated using (public.can_access_subject(id));
create policy "Class slots of shared subjects are readable by group members"
  on public.class_slots for select to authenticated using (public.can_access_subject(subject_id));
create policy "Documents of shared subjects are readable by group members"
  on public.documents for select to authenticated using (public.can_access_subject(subject_id));
create policy "Chunks of shared subjects are readable by group members"
  on public.document_chunks for select to authenticated using (public.can_access_subject(subject_id));

-- Shared planner and board ---------------------------------------------------
-- One planner and one board per subject, edited together by everyone who can access the subject.

create table public.subject_tasks (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  status text not null default 'todo' check (status in ('todo', 'learning', 'practiced', 'mastered')),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index subject_tasks_subject_id_idx on public.subject_tasks (subject_id);

create table public.board_notes (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  content text not null check (char_length(content) <= 2000),
  color text not null default 'bg-yellow-200',
  x integer not null default 100,
  y integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index board_notes_subject_id_idx on public.board_notes (subject_id);

alter table public.subject_tasks enable row level security;
alter table public.board_notes enable row level security;

create policy "Tasks are readable by everyone on the subject"
  on public.subject_tasks for select to authenticated using (public.can_access_subject(subject_id));
create policy "Tasks are added by everyone on the subject"
  on public.subject_tasks for insert to authenticated
  with check (public.can_access_subject(subject_id) and created_by = (select auth.uid()));
create policy "Tasks are updated by everyone on the subject"
  on public.subject_tasks for update to authenticated
  using (public.can_access_subject(subject_id)) with check (public.can_access_subject(subject_id));
create policy "Tasks are deleted by everyone on the subject"
  on public.subject_tasks for delete to authenticated using (public.can_access_subject(subject_id));

create policy "Board notes are readable by everyone on the subject"
  on public.board_notes for select to authenticated using (public.can_access_subject(subject_id));
create policy "Board notes are added by everyone on the subject"
  on public.board_notes for insert to authenticated
  with check (public.can_access_subject(subject_id) and created_by = (select auth.uid()));
create policy "Board notes are updated by everyone on the subject"
  on public.board_notes for update to authenticated
  using (public.can_access_subject(subject_id)) with check (public.can_access_subject(subject_id));
create policy "Board notes are deleted by everyone on the subject"
  on public.board_notes for delete to authenticated using (public.can_access_subject(subject_id));

create trigger subject_tasks_set_updated_at
  before update on public.subject_tasks for each row execute function public.set_updated_at();
create trigger board_notes_set_updated_at
  before update on public.board_notes for each row execute function public.set_updated_at();

-- Live updates for chat, planner and board through Supabase Realtime (skipped where it isn't set up).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.group_messages, public.subject_tasks, public.board_notes;
  end if;
end;
$$;


-- ==================== 20261104000000_reminders.sql ====================

-- reminders delivered automatically, and notification settings on the profile.
--
-- Reminders are personal (never shared with groups). The student decides what, when and how;
-- the scheduler (service role) owns delivery: status, attempts, retries and the delivery log.

alter table public.profiles
  add column telegram_chat_id bigint,
  add column quiet_hours_start time,
  add column quiet_hours_end time,
  add column timezone text not null default 'Asia/Karachi' check (char_length(timezone) <= 64);

-- Students edit their own profile, but only the server links a Telegram chat (after the
-- student opens the bot with a one-time code), so nobody can point reminders at someone else.
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url, notification_channel, quiet_hours_start, quiet_hours_end, timezone)
  on public.profiles to authenticated;

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- Any subject id (account or browser) and its name, for filtering and for the message text.
  subject_key text check (char_length(subject_key) <= 64),
  subject_name text check (char_length(subject_name) <= 120),
  message text not null check (char_length(message) between 1 and 300),
  due_at timestamptz not null,
  channel text not null default 'app'
    check (channel in ('app', 'telegram', 'email', 'push', 'whatsapp', 'sms')),
  source text not null default 'manual' check (source in ('manual', 'nova', 'planner', 'flashcards')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts smallint not null default 0,
  next_attempt_at timestamptz,
  last_error text,
  sent_at timestamptz,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reminders_user_due_idx on public.reminders (user_id, due_at);
create index reminders_pending_due_idx on public.reminders (due_at) where status = 'pending';

alter table public.reminders enable row level security;

create policy "Reminders are readable by their owner"
  on public.reminders for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Reminders are created by their owner"
  on public.reminders for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Reminders are editable by their owner"
  on public.reminders for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Reminders are deletable by their owner"
  on public.reminders for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Delivery fields belong to the scheduler.
revoke update on public.reminders from authenticated;
grant update (message, due_at, channel, seen_at) on public.reminders to authenticated;

create trigger reminders_set_updated_at
  before update on public.reminders
  for each row execute function public.set_updated_at();

create table public.notification_log (
  id bigint generated always as identity primary key,
  reminder_id uuid not null references public.reminders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  channel text not null,
  attempt smallint not null,
  result text not null check (result in ('sent', 'retry', 'failed')),
  error text,
  created_at timestamptz not null default now()
);

create index notification_log_reminder_idx on public.notification_log (reminder_id);

alter table public.notification_log enable row level security;

-- Written only by the scheduler; students can see how their reminders were delivered.
create policy "Delivery log is readable by its owner"
  on public.notification_log for select to authenticated
  using ((select auth.uid()) = user_id);

revoke insert, update, delete on public.notification_log from authenticated;


-- ==================== 20261108000000_flashcard_decks.sql ====================

-- flashcards saved in decks and reviewed on a schedule.
--
-- Flashcards stay personal, but a student may now keep cards for any subject they can access,
-- including one shared with their group (before, only their own subjects).

create table public.flashcard_decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  source_document_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create index flashcard_decks_user_subject_idx on public.flashcard_decks (user_id, subject_id);

alter table public.flashcard_decks enable row level security;

create policy "Decks are readable by their owner"
  on public.flashcard_decks for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Decks are created by their owner on subjects they can access"
  on public.flashcard_decks for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));

create policy "Decks are deletable by their owner"
  on public.flashcard_decks for delete to authenticated
  using ((select auth.uid()) = user_id);

alter table public.flashcards
  add column deck_id uuid references public.flashcard_decks (id) on delete cascade;

create index flashcards_deck_id_idx on public.flashcards (deck_id);

drop policy "Flashcards are created by their owner on their own subjects" on public.flashcards;

create policy "Flashcards are created by their owner on subjects they can access"
  on public.flashcards for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));


-- ==================== 20261108010000_quizzes_and_weak_topics.sql ====================

-- saved quizzes scored on the server, and weak topics.
--
-- The correct answer and explanation of every question are hidden from students' database
-- role (column grants), so they can't be read even through Supabase's REST API. Questions,
-- attempts and answers are written by the server, so a score can't be forged.

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  question_count smallint not null check (question_count between 1 and 30),
  source_document_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create index quizzes_user_subject_idx on public.quizzes (user_id, subject_id);

alter table public.quizzes enable row level security;

create policy "Quizzes are readable by their owner"
  on public.quizzes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Quizzes are created by their owner on subjects they can access"
  on public.quizzes for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));

create policy "Quizzes are deletable by their owner"
  on public.quizzes for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  position smallint not null,
  question text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  correct_index smallint not null check (correct_index between 0 and 3),
  explanation text not null,
  topic text not null,
  unique (quiz_id, position)
);

alter table public.quiz_questions enable row level security;

create policy "Quiz questions are readable by their owner"
  on public.quiz_questions for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.quiz_questions from authenticated;
grant select (id, quiz_id, user_id, position, question, options, topic)
  on public.quiz_questions to authenticated;

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  score smallint not null,
  total smallint not null,
  time_taken_s integer check (time_taken_s >= 0),
  submitted_at timestamptz not null default now()
);

create index quiz_attempts_user_idx on public.quiz_attempts (user_id, submitted_at desc);

alter table public.quiz_attempts enable row level security;

create policy "Attempts are readable by their owner"
  on public.quiz_attempts for select to authenticated
  using ((select auth.uid()) = user_id);

revoke insert, update, delete on public.quiz_attempts from authenticated;

create table public.attempt_answers (
  attempt_id uuid not null references public.quiz_attempts (id) on delete cascade,
  question_id uuid not null references public.quiz_questions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  chosen_index smallint check (chosen_index between 0 and 3),
  is_correct boolean not null,
  primary key (attempt_id, question_id)
);

alter table public.attempt_answers enable row level security;

create policy "Answers are readable by their owner"
  on public.attempt_answers for select to authenticated
  using ((select auth.uid()) = user_id);

revoke insert, update, delete on public.attempt_answers from authenticated;

create table public.weak_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  topic text not null check (char_length(topic) between 1 and 200),
  origin text not null default 'quiz' check (origin in ('quiz', 'flashcard', 'exam', 'manual')),
  note text check (char_length(note) <= 500),
  misses integer not null default 1 check (misses >= 1),
  last_missed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, subject_id, topic)
);

alter table public.weak_topics enable row level security;

create policy "Weak topics are readable by their owner"
  on public.weak_topics for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Weak topics are added by their owner on subjects they can access"
  on public.weak_topics for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));

create policy "Weak topics are updated by their owner"
  on public.weak_topics for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Weak topics are cleared by their owner"
  on public.weak_topics for delete to authenticated
  using ((select auth.uid()) = user_id);


-- ==================== 20261108020000_summaries.sql ====================

-- summaries saved to the student's history. Personal, even in shared subjects.

create table public.summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  content text not null check (char_length(content) between 1 and 60000),
  source_document_ids uuid[] not null default '{}',
  cites_pages boolean not null default false,
  created_at timestamptz not null default now()
);

create index summaries_user_subject_idx on public.summaries (user_id, subject_id, created_at desc);

alter table public.summaries enable row level security;

create policy "Summaries are readable by their owner"
  on public.summaries for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Summaries are saved by their owner on subjects they can access"
  on public.summaries for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));

create policy "Summaries are deletable by their owner"
  on public.summaries for delete to authenticated
  using ((select auth.uid()) = user_id);


-- ==================== 20261108030000_past_paper_processing.sql ====================

-- past papers are processed in the background, like documents.
-- Students upload; the server extracts questions, embeds them and ranks topics, and owns these
-- status fields (there is no update policy for students on past_papers).

alter table public.past_papers
  add column filename text not null default 'paper' check (char_length(filename) <= 200),
  add column status text not null default 'processing'
    check (status in ('processing', 'completed', 'failed')),
  add column failure_reason text,
  add column question_count integer not null default 0;


-- ==================== 20261108040000_ai_usage.sql ====================

-- AI usage per student per day, for the daily budget. Written only by the server.

create table public.ai_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  tokens bigint not null default 0 check (tokens >= 0),
  requests integer not null default 0 check (requests >= 0),
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;

create policy "AI usage is readable by its owner"
  on public.ai_usage for select to authenticated
  using ((select auth.uid()) = user_id);

revoke insert, update, delete on public.ai_usage from authenticated;


-- ==================== 20261121000000_group_message_attachments.sql ====================

-- Files in the group chat: photos, PDFs, audio, video and documents attached to a message.
-- Files are up to 10 MB each. They start in the database; a later migration lets them live in
-- Supabase Storage instead.

-- A message may now be only attachments, with no text.
alter table public.group_messages drop constraint if exists group_messages_body_check;
alter table public.group_messages add constraint group_messages_body_check check (char_length(body) <= 2000);

create table public.group_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id bigint not null references public.group_messages (id) on delete cascade,
  group_id uuid not null references public.study_groups (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  filename text not null check (char_length(filename) between 1 and 200),
  content_type text not null check (char_length(content_type) between 3 and 120),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  data bytea not null,
  created_at timestamptz not null default now()
);

create index group_attachments_message_idx on public.group_attachments (message_id);
create index group_attachments_group_idx on public.group_attachments (group_id, created_at);

alter table public.group_attachments enable row level security;

create policy "Members can see the group's files"
  on public.group_attachments for select to authenticated using (public.is_group_member(group_id));
create policy "Members can attach files to their own messages"
  on public.group_attachments for insert to authenticated
  with check (
    public.is_group_member(group_id)
    and user_id = (select auth.uid())
    and exists (
      select 1 from public.group_messages m
      where m.id = message_id and m.group_id = group_attachments.group_id and m.user_id = (select auth.uid())
    )
  );
create policy "Authors can delete their files"
  on public.group_attachments for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, delete on public.group_attachments to authenticated;


-- ==================== 20261121010000_share_resources.sql ====================

-- Sharing study material into group chats, and keeping the original of uploaded documents.

-- The uploaded file itself (until now only its text was kept), so a PDF can be shared as a PDF.
-- Owner-only, like documents.
create table public.document_files (
  document_id uuid primary key references public.documents (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  content_type text not null,
  size_bytes integer not null check (size_bytes between 1 and 26214400),
  data bytea not null,
  created_at timestamptz not null default now()
);

alter table public.document_files enable row level security;

create policy "Document files are readable by their owner"
  on public.document_files for select to authenticated using (user_id = (select auth.uid()));
create policy "Document files are added by their owner"
  on public.document_files for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Document files are deletable by their owner"
  on public.document_files for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, delete on public.document_files to authenticated;

-- A chat message can carry a copy of something shared from a subject: a quiz, a deck of
-- flashcards, a summary or a document. It's a snapshot, so later edits or deletes by the sharer
-- don't change what the group received.
alter table public.group_messages add column resource jsonb
  check (resource is null or (jsonb_typeof(resource) = 'object' and pg_column_size(resource) < 400000));


-- ==================== 20261121020000_board_note_size.sql ====================

-- Sticky notes on a subject's board can be resized by dragging their corner.
alter table public.board_notes
  add column width smallint not null default 176 check (width between 120 and 480),
  add column height smallint not null default 176 check (height between 120 and 480);


-- ==================== 20261122000000_storage_ocr_push.sql ====================

-- Files in Supabase Storage, uploads that survive a restart, and push, WhatsApp and SMS reminders.

-- Files ----------------------------------------------------------------------
-- With SUPABASE_SERVICE_ROLE_KEY set, uploaded files go to a private Storage bucket and the row
-- keeps only their path. Without it (local development) they stay in `data` as before.
alter table public.document_files
  alter column data drop not null,
  add column storage_path text,
  add constraint document_files_where check (data is not null or storage_path is not null);

alter table public.group_attachments
  alter column data drop not null,
  add column storage_path text,
  add constraint group_attachments_where check (data is not null or storage_path is not null);

-- Objects to remove from Storage. Rows are added whenever a file row goes, however it goes
-- (a deleted message, document, subject, group or account), and the server empties the queue.
create table public.storage_trash (
  path text primary key,
  queued_at timestamptz not null default now()
);
alter table public.storage_trash enable row level security;
-- No policies: only the server touches it.

create function public.queue_storage_delete() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.storage_path is not null then
    insert into public.storage_trash (path) values (old.storage_path) on conflict do nothing;
  end if;
  return old;
end;
$$;

create trigger document_files_trash after delete on public.document_files
  for each row execute function public.queue_storage_delete();
create trigger group_attachments_trash after delete on public.group_attachments
  for each row execute function public.queue_storage_delete();

-- Background processing that survives restarts -------------------------------
-- A job that was running when the server stopped is picked up again; after three tries the
-- upload is marked failed.
alter table public.documents
  add column processing_started_at timestamptz,
  add column processing_attempts smallint not null default 0;

alter table public.past_papers
  add column source_text text,
  add column processing_started_at timestamptz,
  add column processing_attempts smallint not null default 0;

-- Reminder channels ------------------------------------------------------------
-- A phone number for WhatsApp and SMS, in international format (+923001234567).
alter table public.profiles
  add column phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');
grant update (phone) on public.profiles to authenticated;

-- Browsers that agreed to receive push notifications.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy "Push subscriptions are readable by their owner"
  on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "Push subscriptions are added by their owner"
  on public.push_subscriptions for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Push subscriptions are deletable by their owner"
  on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.push_subscriptions to authenticated;


-- ==================== 20261122010000_weekly_email_and_schedule.sql ====================

-- Weekly progress email ----------------------------------------------------------
-- Sent on Sunday evening in the student's time zone to those who turn it on.
alter table public.profiles
  add column weekly_email boolean not null default false,
  add column weekly_email_sent_at timestamptz;
grant update (weekly_email) on public.profiles to authenticated;

-- Subjects keep their class times on the account (colour already had a column), so a subject
-- looks the same on every device.
alter table public.subjects
  add column schedule jsonb not null default '[]'
    check (jsonb_typeof(schedule) = 'array' and pg_column_size(schedule) < 8000);


-- ==================== 20261129000000_profile_study_goal.sql ====================

-- The weekly study goal (days per week) is kept on the account, like the name and photo, so it is
-- the same on every device. The photo is a small data: URL the app shrinks before saving.
alter table public.profiles
  add column study_goal_days smallint not null default 5 check (study_goal_days between 1 and 7),
  add constraint profiles_avatar_size check (avatar_url is null or char_length(avatar_url) <= 200000);
grant update (study_goal_days) on public.profiles to authenticated;


-- ==================== 20261129010000_group_replies_reactions.sql ====================

-- Group chat: replying to a message, and emoji reactions.

alter table public.group_messages
  add column reply_to bigint references public.group_messages (id) on delete set null;

create table public.group_reactions (
  message_id bigint not null references public.group_messages (id) on delete cascade,
  group_id uuid not null references public.study_groups (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create index group_reactions_group_idx on public.group_reactions (group_id, message_id);

alter table public.group_reactions enable row level security;

create policy "Members can see the group's reactions"
  on public.group_reactions for select to authenticated using (public.is_group_member(group_id));
create policy "Members react as themselves to messages in their group"
  on public.group_reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_group_member(group_id)
    and exists (
      select 1 from public.group_messages m
      where m.id = message_id and m.group_id = group_reactions.group_id
    )
  );
create policy "Members remove their own reactions"
  on public.group_reactions for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, delete on public.group_reactions to authenticated;


-- ==================== 20261129020000_canvases.sql ====================

-- Boards as free canvases: sticky notes, text, ink (pens and highlighters), shapes and framed
-- pictures, kept as one JSON document per board.
-- A subject's board is shared by everyone who can open the subject; each student also has one
-- personal board for all their subjects (subject_id is null). `version` goes up on every save so
-- two people editing at once never silently overwrite each other.

create table public.canvases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid unique references public.subjects (id) on delete cascade,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  version integer not null default 0,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One personal board per student.
create unique index canvases_personal_idx on public.canvases (owner_id) where subject_id is null;

alter table public.canvases enable row level security;

create function public.can_use_canvas(sid uuid, owner uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select case
    when sid is null then owner = (select auth.uid())
    else public.can_access_subject(sid)
  end
$$;

create policy "Boards are readable by everyone on the subject, personal ones by their owner"
  on public.canvases for select to authenticated using (public.can_use_canvas(subject_id, owner_id));
create policy "Boards are created by everyone on the subject"
  on public.canvases for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.can_use_canvas(subject_id, owner_id));
create policy "Boards are edited by everyone on the subject"
  on public.canvases for update to authenticated
  using (public.can_use_canvas(subject_id, owner_id))
  with check (public.can_use_canvas(subject_id, owner_id));
create policy "Personal boards are deleted by their owner"
  on public.canvases for delete to authenticated using (owner_id = (select auth.uid()));

create trigger canvases_set_updated_at
  before update on public.canvases for each row execute function public.set_updated_at();


-- ==================== 20261201000000_many_boards.sql ====================

-- Many boards per subject (e.g. one per chapter), and many personal boards per student.
-- Each board gets a title and a position; the oldest board of a subject keeps receiving notes
-- added the old way (e.g. by Nova).

alter table public.canvases drop constraint if exists canvases_subject_id_key;
drop index if exists public.canvases_personal_idx;

alter table public.canvases
  add column title text not null default 'Board' check (char_length(title) between 1 and 80),
  add column position integer not null default 0;

create index canvases_subject_idx on public.canvases (subject_id, position, created_at);
create index canvases_owner_personal_idx on public.canvases (owner_id, position, created_at)
  where subject_id is null;

-- A board can be deleted by whoever made it, or by the subject's owner.
drop policy "Personal boards are deleted by their owner" on public.canvases;
create policy "Boards are deleted by their maker or the subject's owner"
  on public.canvases for delete to authenticated
  using (
    owner_id = (select auth.uid())
    or exists (
      select 1 from public.subjects s
      where s.id = canvases.subject_id and s.user_id = (select auth.uid())
    )
  );


-- ==================== 20261201010000_voice_note_transcripts.sql ====================

-- Voice notes in group chat get a written transcript, made in the background after posting.
-- transcript_status: null for files that aren't voice notes, then pending -> done | failed.

alter table public.group_attachments
  add column transcript text check (char_length(transcript) <= 20000),
  add column transcript_status text check (transcript_status in ('pending', 'done', 'failed'));


-- ==================== 20261201020000_calendar_feed.sql ====================

-- A private calendar link per student: Google Calendar, Apple Calendar or Outlook subscribe to it
-- and show their exam dates, classes and reminders. The token is the only key, so it can be
-- replaced (old link stops working) or removed at any time.

alter table public.profiles
  add column calendar_token text unique check (char_length(calendar_token) between 20 and 80);


-- ==================== 20261205000000_document_transcripts.sql ====================

-- Lecture recordings are transcribed once, when they are uploaded; the text is kept so the
-- indexing job (and a retry of it) never pays for a second transcription.
alter table public.documents
  add column transcript text check (char_length(transcript) <= 2000000);


-- ==================== 20261205010000_topic_mastery.sql ====================

-- What the app knows about each student, topic by topic -------------------------------------
-- topic_results: every answer the student gives (quizzes, timed exams), right or wrong.
--   Mastery, trends and "fixed" weak points are worked out from it.
-- topic_chapters: which chapter of the subject each tested topic belongs to.
-- subject_outlines: the subject's chapters and their topics, read from its notes, so chapters
--   that haven't been tested yet show too.

create table public.topic_results (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  topic text not null check (char_length(topic) between 1 and 200),
  correct boolean not null,
  origin text not null default 'quiz' check (origin in ('quiz', 'exam', 'flashcard')),
  created_at timestamptz not null default now()
);
create index topic_results_by_student on public.topic_results (user_id, subject_id, topic, created_at desc);

alter table public.topic_results enable row level security;

create policy "Topic results are readable by their owner"
  on public.topic_results for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Topic results are added by their owner on subjects they can access"
  on public.topic_results for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));

create policy "Topic results are removed by their owner"
  on public.topic_results for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.topic_chapters (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  topic text not null check (char_length(topic) between 1 and 200),
  chapter text not null check (char_length(chapter) between 1 and 200),
  primary key (user_id, subject_id, topic)
);

alter table public.topic_chapters enable row level security;

create policy "Topic chapters are readable by their owner"
  on public.topic_chapters for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Topic chapters are added by their owner on subjects they can access"
  on public.topic_chapters for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));

create policy "Topic chapters are updated by their owner"
  on public.topic_chapters for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Topic chapters are removed by their owner"
  on public.topic_chapters for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.subject_outlines (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  chapters jsonb not null default '[]'
    check (jsonb_typeof(chapters) = 'array' and pg_column_size(chapters) < 64000),
  document_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (user_id, subject_id)
);

alter table public.subject_outlines enable row level security;

create policy "Outlines are readable by their owner"
  on public.subject_outlines for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Outlines are added by their owner on subjects they can access"
  on public.subject_outlines for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_access_subject(subject_id));

create policy "Outlines are updated by their owner"
  on public.subject_outlines for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Outlines are removed by their owner"
  on public.subject_outlines for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Quiz questions say which chapter they test.
alter table public.quiz_questions add column chapter text check (char_length(chapter) <= 200);

-- Earlier quiz answers count from day one.
insert into public.topic_results (user_id, subject_id, topic, correct, origin, created_at)
select a.user_id, q.subject_id, qq.topic, a.is_correct, 'quiz', t.submitted_at
from public.attempt_answers a
join public.quiz_questions qq on qq.id = a.question_id
join public.quizzes q on q.id = qq.quiz_id
join public.quiz_attempts t on t.id = a.attempt_id;

-- Results are written by the server after it has checked the answer, never by the student.
revoke insert, update, delete on public.topic_results from authenticated;
grant select (chapter) on public.quiz_questions to authenticated;


-- ==================== 20261205020000_mind_map.sql ====================

-- Mind map: the subtopics under each topic of a subject's map, read from its notes.
-- Keys are topic names from subject_outlines.chapters, values are lists of subtopic names.

alter table public.subject_outlines
  add column subtopics jsonb not null default '{}'
    check (jsonb_typeof(subtopics) = 'object' and pg_column_size(subtopics) < 64000);


-- ==================== 20261226000000_admin_and_credits.sql ====================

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


-- ==================== 20261226010000_table_rights.sql ====================

-- Lets signed-in students use the tables. Older Supabase projects gave these rights to every new
-- table by themselves; newer ones don't, and then the app answers "permission denied".
-- Row-level security still decides which rows each student sees. Safe to run more than once.

grant usage on schema public to authenticated;

grant select on
  public.ai_usage,
  public.attempt_answers,
  public.notification_log,
  public.quiz_attempts,
  public.topic_results
to authenticated;

grant select, insert, update, delete on
  public.board_notes,
  public.canvases,
  public.class_slots,
  public.document_chunks,
  public.document_files,
  public.documents,
  public.exam_predictions,
  public.flashcard_decks,
  public.flashcard_reviews,
  public.flashcards,
  public.group_attachments,
  public.group_members,
  public.group_messages,
  public.group_reactions,
  public.group_subjects,
  public.past_paper_questions,
  public.past_papers,
  public.push_subscriptions,
  public.quizzes,
  public.storage_trash,
  public.study_groups,
  public.subject_outlines,
  public.subject_tasks,
  public.subjects,
  public.summaries,
  public.topic_chapters,
  public.weak_topics
to authenticated;

grant select, insert, delete on
  public.profiles,
  public.reminders
to authenticated;

grant usage, select on sequence public.admin_log_id_seq, public.flashcard_reviews_id_seq, public.group_messages_id_seq, public.notification_log_id_seq, public.topic_results_id_seq to authenticated;


-- ==================== 20270101000000_ai_cost.sql ====================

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


-- ==================== 20270101010000_live_subject.sql ====================

-- Which subject a live call is about, so Nova searches the right notes during it, and what its
-- answers alone cost, which is compared with the least a call costs for its length.
-- Run after 20270101000000_ai_cost.sql. Safe to run more than once.
alter table public.live_sessions
  add column if not exists subject_id uuid references public.subjects (id) on delete set null,
  add column if not exists reported_micros bigint not null default 0 check (reported_micros >= 0);
create index if not exists live_sessions_subject_id_idx on public.live_sessions (subject_id);


commit;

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

-- ==================== 20270102010000_task_tags.sql ====================

-- Coloured tags on planner tasks: a short list of {"name", "color"}, kept on the task so everyone
-- who can see the subject's tasks sees the same tags.

alter table public.subject_tasks
  add column if not exists tags jsonb not null default '[]'
  check (jsonb_typeof(tags) = 'array' and pg_column_size(tags) < 4000);

-- ==================== 20270102020000_block_students.sql ====================

-- Admins can block a student. Kept with their other admin settings, which only the server reads.

alter table public.ai_credits
  add column if not exists blocked_at timestamptz,
  add column if not exists block_reason text not null default ''
    check (char_length(block_reason) <= 200);
