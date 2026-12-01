-- Weekly progress email ----------------------------------------------------------
-- Sent on Sunday evening in the student's time zone to those who turn it on.
alter table public.profiles
  add column weekly_email boolean not null default false,
  add column weekly_email_sent_at timestamptz;
grant update (weekly_email) on public.profiles to authenticated;

-- Subjects keep their class times on the account (colour already had a column), so a subject
-- looks the same on every device.
alter table public.subjects
  add column schedule jsonb not null default '[]'
    check (jsonb_typeof(schedule) = 'array' and pg_column_size(schedule) < 8000);
