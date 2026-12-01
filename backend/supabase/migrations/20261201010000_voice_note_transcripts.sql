-- Voice notes in group chat get a written transcript, made in the background after posting.
-- transcript_status: null for files that aren't voice notes, then pending -> done | failed.

alter table public.group_attachments
  add column transcript text check (char_length(transcript) <= 20000),
  add column transcript_status text check (transcript_status in ('pending', 'done', 'failed'));
