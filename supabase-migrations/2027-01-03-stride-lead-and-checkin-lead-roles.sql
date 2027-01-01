-- ─────────────────────────────────────────────────────────────────────────────
-- Rename the LEAD role to STRIDE_LEAD, ahead of the new CHECKIN_LEAD role. Run
-- this whole file in the Supabase SQL Editor. Idempotent: safe to re-run. It
-- runs as one transaction, so it either applies in full or not at all.
--
-- When to run it: IMMEDIATELY AFTER the app code that knows STRIDE_LEAD is live
-- on production. The old code only recognises 'LEAD' and the new code only
-- recognises 'STRIDE_LEAD', and every environment shares this database, so:
--   * run it before the deploy → current leads lose the portal until it lands
--   * run it long after        → current leads lose the portal until you do
-- Either way the gap is the time between the two steps. Keep it to minutes and
-- avoid a time when a run is being checked in.
--
-- What it does:
--   * users.role         'LEAD' → 'STRIDE_LEAD'   (every current lead)
--   * events.owner_role  'LEAD' → 'STRIDE_LEAD'   (every lead-created event)
--   * events_owner_role_check now allows 'ADMIN' and 'STRIDE_LEAD'
--
-- What it does not do:
--   * CHECKIN_LEAD needs no schema change. users.role is plain text with no
--     CHECK constraint, and a check-in lead can never create an event, so
--     owner_role never holds that value. Grant it from Admin → Users.
--   * RLS is untouched: no policy names the LEAD role.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- The old constraint would reject the new value, so it goes first.
alter table public.events drop constraint if exists events_owner_role_check;

update public.events
   set owner_role = 'STRIDE_LEAD'
 where owner_role = 'LEAD';

alter table public.events
  add constraint events_owner_role_check check (owner_role in ('ADMIN', 'STRIDE_LEAD'));

comment on column public.events.owner_role is
  'Role of the creator, stamped at creation. STRIDE_LEAD events are the only ones a stride lead may see or manage.';

update public.users
   set role = 'STRIDE_LEAD',
       updated_at = now()
 where role = 'LEAD';

commit;

-- Nothing should be left on the old value. Both counts must read 0.
select
  (select count(*) from public.users  where role = 'LEAD')       as users_still_lead,
  (select count(*) from public.events where owner_role = 'LEAD') as events_still_lead;
