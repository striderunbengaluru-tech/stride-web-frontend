-- ─────────────────────────────────────────────────────────────────────────────
-- Stride Select waitlist: phone number. Run this whole file in the Supabase SQL
-- Editor. Idempotent: safe to re-run. Run it BEFORE deploying the form change,
-- or new entries fail to save (the action inserts into this column).
--
-- What it does:
--   Adds public.stride_select_waitlist.phone: the applicant's 10-digit mobile
--   number, digits only, no country code. The same rule as slay_invites.whatsapp
--   and the form's Zod schema (PHONE_PATTERN in src/lib/utils/phone.ts).
--
-- Semantics:
--   * Nullable on purpose: entries made before this change have no number. The
--     form requires it from now on, so every new row has one.
--   * RLS and grants are unchanged: the table stays private, service role only.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stride_select_waitlist
  add column if not exists phone text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'stride_select_waitlist_phone_check'
      and conrelid = 'public.stride_select_waitlist'::regclass
  ) then
    alter table public.stride_select_waitlist
      add constraint stride_select_waitlist_phone_check
      check (phone is null or phone ~ '^[0-9]{10}$');
  end if;
end $$;
