-- ─────────────────────────────────────────────────────────────────────────────
-- Route laps: a loop route can be run more than once round. Run this whole
-- file in the Supabase SQL Editor. Idempotent: safe to re-run. It only adds a
-- column with a default, so it can run before or after the code deploys: until
-- it exists, routes load and save as one lap, and saving a route with more
-- than one lap asks for this file to be run.
--
--   laps   how many times round the loop the run goes (1 for every route
--          that is not a loop). distance_m stays the length of ONE lap.
--
-- Access is unchanged: both tables keep RLS on with no policies.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.event_routes add column if not exists laps integer not null default 1;
alter table public.saved_routes add column if not exists laps integer not null default 1;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'event_routes_laps_range') then
    alter table public.event_routes add constraint event_routes_laps_range check (laps between 1 and 50);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'saved_routes_laps_range') then
    alter table public.saved_routes add constraint saved_routes_laps_range check (laps between 1 and 50);
  end if;
end $$;

notify pgrst, 'reload schema';

-- Check: expect two rows, one per table.
select table_name, column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public' and column_name = 'laps' and table_name in ('event_routes', 'saved_routes')
order by table_name;
