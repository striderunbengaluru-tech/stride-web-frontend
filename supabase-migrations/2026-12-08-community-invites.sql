-- ─────────────────────────────────────────────────────────────────────────────
-- Stride WhatsApp community invites — run this whole file in the Supabase SQL
-- Editor BEFORE deploying the app code. Idempotent: safe to re-run.
--
-- Same shape and rules as slay_invites (2026-11-07-slay-invites.sql):
--   1. public.community_invites — one row per application from the
--      /join-whatsapp-community form: full name, email, contact number,
--      Instagram handle and the goal Stride should help them reach. An admin
--      reviews it; approved applicants are emailed the WhatsApp community link.
--   2. RLS on, NO policies, and no anon/authenticated grants: private personal
--      data. The only writer is submitCommunityApplicationAction, which
--      validates and rate-limits server-side and inserts through adminClient.
--   3. One application per email (unique on lower(email)). A repeat is told
--      it has already applied. One per contact number as well, taken quietly.
--   4. created_at index for the site-wide flood cap; (status, created_at) for
--      the review queue.
--
-- Semantics:
--   * contact_number: 10-digit Indian mobile, digits only, no country code.
--   * instagram: stored without the leading '@'.
--   * goal: more than 20 words, enforced by the app's Zod schema; the column
--     check is a length backstop only.
--   * status: PENDING → APPROVED (invite emailed) or REJECTED, from the
--     Community Approvals tab in /admin. Approval claims the row first, then
--     emails; a failed send puts it back to PENDING.
-- ─────────────────────────────────────────────────────────────────────────────

-- ═══ 0 ── shared trigger function (already exists; harmless to re-issue) ═════
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ═══ 1 ── community_invites ═════════════════════════════════════════════════
create table if not exists public.community_invites (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null check (char_length(full_name) between 2 and 80),
  email           text not null check (char_length(email) <= 254),
  contact_number  text not null check (contact_number ~ '^\d{10}$'),
  instagram       text not null check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  goal            text not null check (char_length(goal) between 40 and 1000),
  rules_accepted  boolean not null check (rules_accepted),
  status          text not null default 'PENDING'
                    check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_at     timestamptz,
  reviewed_by     text,       -- admin display-name snapshot, not a user id (survives hardDeleteUser)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index if not exists community_invites_email_key
  on public.community_invites (lower(email));

create unique index if not exists community_invites_contact_number_key
  on public.community_invites (contact_number);

create index if not exists community_invites_created_idx
  on public.community_invites (created_at desc);

create index if not exists community_invites_status_created_idx
  on public.community_invites (status, created_at desc);

drop trigger if exists community_invites_set_updated_at on public.community_invites;
create trigger community_invites_set_updated_at
  before update on public.community_invites
  for each row execute function public.set_updated_at();

-- ═══ 2 ── access ════════════════════════════════════════════════════════════
alter table public.community_invites enable row level security;
revoke all on public.community_invites from anon, authenticated;

-- PostgREST caches the schema; reload it so the API sees the new table now.
notify pgrst, 'reload schema';
