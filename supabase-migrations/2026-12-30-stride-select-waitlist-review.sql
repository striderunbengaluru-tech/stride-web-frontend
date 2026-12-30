-- ─────────────────────────────────────────────────────────────────────────────
-- Stride Select waitlist review — run this whole file in the Supabase SQL Editor
-- AFTER 2026-12-30-stride-select-waitlist.sql and BEFORE opening
-- /admin/stride-select. Idempotent: safe to re-run.
--
-- What it does:
--   1. Adds the review columns the admin tab needs: status (PENDING → APPROVED
--      or REJECTED), reviewed_at and reviewed_by. Every existing row starts as
--      PENDING.
--   2. An index for the tab's query: one status, ordered by created_at.
--
-- Nothing here changes access. RLS stays on with no policies and the grants
-- stay revoked; the admin tab reads and writes through adminClient after an
-- ADMIN role check.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stride_select_waitlist
  add column if not exists status      text not null default 'PENDING'
    check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by text;

create index if not exists stride_select_waitlist_status_created_idx
  on public.stride_select_waitlist (status, created_at);
