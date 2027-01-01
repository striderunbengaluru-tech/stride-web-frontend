-- ─────────────────────────────────────────────────────────────────────────────
-- Event routes: the mapped line runners follow on run day. Run this whole file
-- in the Supabase SQL Editor. Idempotent: safe to re-run. It only adds a table,
-- so it can run before or after the code deploys: until it exists the route
-- editor shows a "run this file" notice and event pages simply show no map.
--
-- One row per event:
--   waypoints   what the admin clicked in the route editor, kept so the route
--               can be reopened and edited: [{ "lng", "lat", "snap", "at" }, ...]
--               (`at` is the point's index in `path`)
--   path        the full line to follow, as [[lng, lat], ...]
--   distance_m  length of `path`, computed on the server when it is saved
--
-- Access: RLS is on with NO policies, so neither `anon` nor `authenticated`
-- can read or write this table through PostgREST. The app reads it on the
-- server with the service role (and only serves a route for a published
-- event), and writes it from an event-manager server action.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.event_routes (
  event_id    text primary key references public.events(id) on delete cascade,
  waypoints   jsonb not null,
  path        jsonb not null,
  distance_m  integer not null check (distance_m >= 0),
  updated_by  text,
  updated_at  timestamptz not null default now()
);

alter table public.event_routes enable row level security;

revoke all on public.event_routes from anon, authenticated;

-- Check: expect one row, rls_enabled = true, policies = 0.
select
  c.relrowsecurity as rls_enabled,
  (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'event_routes') as policies
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'event_routes';
