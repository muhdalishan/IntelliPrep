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
