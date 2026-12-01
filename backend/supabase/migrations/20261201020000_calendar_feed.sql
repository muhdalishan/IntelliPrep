-- A private calendar link per student: Google Calendar, Apple Calendar or Outlook subscribe to it
-- and show their exam dates, classes and reminders. The token is the only key, so it can be
-- replaced (old link stops working) or removed at any time.

alter table public.profiles
  add column calendar_token text unique check (char_length(calendar_token) between 20 and 80);
