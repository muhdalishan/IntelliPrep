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
