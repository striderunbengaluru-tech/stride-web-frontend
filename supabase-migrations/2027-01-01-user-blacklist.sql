-- ─────────────────────────────────────────────────────────────────────────────
-- User blacklist. Run this whole file in the Supabase SQL Editor. Idempotent:
-- safe to re-run. Run it BEFORE deploying the code change: the admin users
-- page, the registrations panel, the check-in list and the register route all
-- select this column, and fail without it.
--
-- What it does:
--   1. Adds public.users.is_blacklisted (boolean, not null, default false).
--   2. Stops a signed-in runner from changing their own flag through PostgREST.
--
-- Semantics:
--   * A blacklisted user cannot start a NEW event registration or application.
--     That rule is enforced in POST /api/events/register, which reads this
--     column fresh with the service role before it writes anything.
--   * Registrations they already hold are untouched: tickets stay valid, an
--     approved application can still be paid for, and check-in still works.
--   * Only an admin flips it, through setUserBlacklistAction (service role).
--     Setting it back to false restores registration with nothing else to undo.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.users
  add column if not exists is_blacklisted boolean not null default false;

-- ═══ Client write guard ══════════════════════════════════════════════════════
-- The "Users can update own profile" policy gates on row ownership only, so
-- without this a blacklisted runner could PATCH their own row back to false.
-- A dedicated trigger rather than an edit to enforce_users_privileged_columns:
-- that function's live definition is not in this repo, and replacing it blind
-- could drop a column it protects today.
create or replace function public.enforce_users_blacklist_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon')
     and new.is_blacklisted is distinct from old.is_blacklisted then
    raise exception 'Column "is_blacklisted" on public.users is not client-updatable'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_users_blacklist_guard on public.users;
create trigger enforce_users_blacklist_guard
  before update on public.users
  for each row execute procedure public.enforce_users_blacklist_guard();

-- Second line of defence, and it keeps the flag unreadable from the browser:
-- every read and write of this column goes through the service role.
revoke update (is_blacklisted) on public.users from anon, authenticated;
revoke select (is_blacklisted) on public.users from anon, authenticated;
