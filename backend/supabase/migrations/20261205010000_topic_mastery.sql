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
