-- ─────────────────────────────────────────────────────────────────────────────
-- Stride Select waitlist — run this whole file in the Supabase SQL Editor BEFORE
-- the /stride-select form can save anything. Idempotent: safe to re-run.
--
-- What it does:
--   1. public.stride_select_waitlist — one row per entry from the /stride-select
--      form: full name, email, Instagram handle and why they want to join.
--   2. RLS on, and NO policies: the table is private personal data. The only
--      writer is joinSelectWaitlistAction, which validates and rate-limits
--      server-side and then inserts through adminClient (service_role, bypasses
--      RLS). Grants are also revoked from anon/authenticated, so the public anon
--      key cannot reach the table through PostgREST even if a policy is added
--      by mistake later.
--   3. One entry per email. A repeat is accepted by the form without a second row.
--   4. An index on created_at for the action's site-wide flood cap.
--
-- Semantics:
--   * email is stored lower-cased by the action; the unique index is on
--     lower(email) as well, so a hand-written row cannot dodge it by case.
--   * instagram is stored without the leading '@'.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.stride_select_waitlist (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (char_length(full_name) between 2 and 80),
  email       text not null check (char_length(email) <= 254),
  instagram   text not null check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  reason      text not null check (char_length(reason) between 10 and 500),
  created_at  timestamptz not null default now()
);

create unique index if not exists stride_select_waitlist_email_key
  on public.stride_select_waitlist (lower(email));

-- The flood cap: "how many entries in the last N minutes".
create index if not exists stride_select_waitlist_created_idx
  on public.stride_select_waitlist (created_at desc);

alter table public.stride_select_waitlist enable row level security;
revoke all on public.stride_select_waitlist from anon, authenticated;
