-- Mind map: the subtopics under each topic of a subject's map, read from its notes.
-- Keys are topic names from subject_outlines.chapters, values are lists of subtopic names.

alter table public.subject_outlines
  add column subtopics jsonb not null default '{}'
    check (jsonb_typeof(subtopics) = 'object' and pg_column_size(subtopics) < 64000);
