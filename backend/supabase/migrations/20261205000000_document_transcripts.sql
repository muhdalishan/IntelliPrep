-- Lecture recordings are transcribed once, when they are uploaded; the text is kept so the
-- indexing job (and a retry of it) never pays for a second transcription.
alter table public.documents
  add column transcript text check (char_length(transcript) <= 2000000);
