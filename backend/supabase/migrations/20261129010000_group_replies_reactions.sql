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
