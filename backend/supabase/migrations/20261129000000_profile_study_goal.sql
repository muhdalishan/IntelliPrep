-- The weekly study goal (days per week) is kept on the account, like the name and photo, so it is
-- the same on every device. The photo is a small data: URL the app shrinks before saving.
alter table public.profiles
  add column study_goal_days smallint not null default 5 check (study_goal_days between 1 and 7),
  add constraint profiles_avatar_size check (avatar_url is null or char_length(avatar_url) <= 200000);
grant update (study_goal_days) on public.profiles to authenticated;
