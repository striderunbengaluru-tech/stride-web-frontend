-- ─────────────────────────────────────────────────────────────────────────────
-- Route coins: spots an admin drops on a route's map for runners to collect,
-- for fun only. Run this whole file in the Supabase SQL Editor. Idempotent:
-- safe to re-run. It only adds a column with a default, so it can run before
-- or after the code deploys: until it exists, routes load and save without
-- coins, and saving a route that has coins asks for this file to be run.
--
--   coins   where each coin sits, as [[lng, lat], ...]
--
-- Coins are never recorded per runner: a runner's count lives on their phone
-- for the length of the run, so it cannot reach the leaderboard or milestones.
-- Access is unchanged: both tables keep RLS on with no policies.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.event_routes add column if not exists coins jsonb not null default '[]'::jsonb;
alter table public.saved_routes add column if not exists coins jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';

-- Check: expect two rows, one per table.
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public' and column_name = 'coins' and table_name in ('event_routes', 'saved_routes')
order by table_name;
