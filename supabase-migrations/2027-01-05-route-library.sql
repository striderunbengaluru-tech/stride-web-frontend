-- ─────────────────────────────────────────────────────────────────────────────
-- Route library: named routes that are reused across events. Run this whole
-- file in the Supabase SQL Editor. Idempotent: safe to re-run. It only adds a
-- table, so it can run before or after the code deploys: until it exists the
-- route editor shows a "run this file" notice in its Saved routes panel.
--
-- A saved route is a template. Choosing one in the route editor COPIES it into
-- the event's own row in event_routes, so renaming, editing or deleting a saved
-- route never changes an event that already uses it.
--
--   name        what staff call the route; unique ignoring case
--   waypoints   the clicked points, as in event_routes
--   path        the full line, as [[lng, lat], ...]
--   distance_m  length of `path`, computed on the server
--   turn_count  turns called out to runners, computed on the server
--
-- Access: RLS is on with NO policies, so neither `anon` nor `authenticated`
-- can read or write this table through PostgREST. The app reads and writes it
-- on the server with the service role, from event-manager server actions.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.saved_routes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 60),
  waypoints   jsonb not null,
  path        jsonb not null,
  distance_m  integer not null check (distance_m >= 0),
  turn_count  integer not null default 0 check (turn_count >= 0),
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index if not exists saved_routes_name_key on public.saved_routes (lower(name));

alter table public.saved_routes enable row level security;

revoke all on public.saved_routes from anon, authenticated;

-- Check: expect one row, rls_enabled = true, policies = 0.
select
  c.relrowsecurity as rls_enabled,
  (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'saved_routes') as policies
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'saved_routes';
