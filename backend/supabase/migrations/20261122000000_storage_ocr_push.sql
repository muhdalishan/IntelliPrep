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
