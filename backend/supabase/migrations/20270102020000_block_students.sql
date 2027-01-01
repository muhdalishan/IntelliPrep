-- Admins can block a student. Kept with their other admin settings, which only the server reads.

alter table public.ai_credits
  add column if not exists blocked_at timestamptz,
  add column if not exists block_reason text not null default ''
    check (char_length(block_reason) <= 200);
