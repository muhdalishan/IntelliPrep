-- Coloured tags on planner tasks: a short list of {"name", "color"}, kept on the task so everyone
-- who can see the subject's tasks sees the same tags.

alter table public.subject_tasks
  add column if not exists tags jsonb not null default '[]'
  check (jsonb_typeof(tags) = 'array' and pg_column_size(tags) < 4000);
