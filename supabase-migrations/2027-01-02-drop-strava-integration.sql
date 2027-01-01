-- ─────────────────────────────────────────────────────────────────────────────
-- Retire the Strava integration. Run this whole file in the Supabase SQL
-- Editor. Idempotent: safe to re-run. PERMANENT: the two tables and everything
-- in them are gone once it runs.
--
-- Order matters. Run it LAST, after both of these:
--   1. `node --env-file=.env.local scripts/strava-teardown.mjs --run`
--      Revokes Stride's access on Strava for every connected member and deletes
--      their rows. It needs the tokens stored in strava_connections, so it
--      cannot run after this file.
--   2. The code that removes the integration is live on production. Until then
--      the leaderboard, profile pages and account deletion still read these
--      tables and would fail without them.
--
-- What it drops:
--   * public.strava_activities   (the last five public runs per member)
--   * public.strava_connections  (encrypted OAuth tokens and yearly totals)
--   * the km-board functions, in case 2026-09-24-drop-km-board-functions.sql
--     was never applied
--
-- What it leaves alone:
--   * users.strava_url          the member's own Strava profile link
--   * events.strava_route_url   the run route link on an event
--   Neither ever depended on the integration.
-- ─────────────────────────────────────────────────────────────────────────────

-- Refuse to run while any member is still connected: a row here means step 1
-- has not finished, and dropping the table would strand a live authorisation on
-- Strava's side with no token left to revoke it.
do $$
declare
  remaining bigint;
begin
  if to_regclass('public.strava_connections') is not null then
    execute 'select count(*) from public.strava_connections' into remaining;
    if remaining > 0 then
      raise exception
        'strava_connections still holds % row(s). Run scripts/strava-teardown.mjs --run first.',
        remaining;
    end if;
  end if;
end;
$$;

drop function if exists public.leaderboard_km_top(int);
drop function if exists public.leaderboard_km_rank_for(text);

-- Indexes, constraints and RLS settings go with their tables.
drop table if exists public.strava_activities;
drop table if exists public.strava_connections;
