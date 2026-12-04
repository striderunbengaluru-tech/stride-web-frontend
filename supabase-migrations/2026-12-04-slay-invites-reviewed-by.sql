-- slay_invites.reviewed_by was declared in 2026-11-07-slay-invites.sql but is
-- missing from the live table, so /admin/slay's list query failed (42703) and
-- showed an empty queue, and approve/reject could not write the reviewer.
-- Additive and idempotent: safe to run more than once.
alter table public.slay_invites
  add column if not exists reviewed_by text; -- admin display-name snapshot, not a user id (survives hardDeleteUser)

-- PostgREST caches the schema; reload it so the API sees the new column now.
notify pgrst, 'reload schema';
