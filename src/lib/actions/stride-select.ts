'use server'

import { headers } from 'next/headers'
import { adminClient } from '@/lib/supabase/admin'
import { checkRateLimit, type RateLimitConfig } from '@/lib/rate-limit'
import {
  selectWaitlistSchema,
  type SelectWaitlistEntry,
  type SelectWaitlistField,
} from '@/lib/validations/stride-select'

/**
 * Two layers, the same as the Slay application. Per visitor: a few honest
 * retries, counted in memory per server instance. Site-wide: a cap on entries
 * stored in the last few minutes, counted in the database, so it holds across
 * every instance and only bites on a flood.
 */
const WAITLIST_LIMIT: RateLimitConfig = { limit: 5, windowMs: 10 * 60_000 }
const FLOOD_CAP = { max: 30, windowMs: 10 * 60_000 }

/** Bots fill every field; people never see this one. */
const HONEYPOT_FIELD = 'company'

/** Postgres unique_violation: this email is already on the waitlist. */
const UNIQUE_VIOLATION = '23505'

export type SelectWaitlistState =
  | { status: 'idle' }
  | { status: 'success' }
  | {
      status: 'error'
      message: string
      fieldErrors: Partial<Record<SelectWaitlistField, string>>
      /** What was submitted, so the form can refill itself. React resets it after every action. */
      values: Record<SelectWaitlistField, string>
    }

/** True when the site-wide cap is reached. Reads a count only, never row data. */
async function isFlooded(): Promise<boolean> {
  const since = new Date(Date.now() - FLOOD_CAP.windowMs).toISOString()
  const { count, error } = await adminClient
    .from('stride_select_waitlist')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', since)
  if (error) throw new Error(error.message)
  return (count ?? 0) >= FLOOD_CAP.max
}

/**
 * Stores one entry in public.stride_select_waitlist (see
 * supabase-migrations/2026-12-30-stride-select-waitlist.sql and its
 * -phone.sql follow-up).
 *
 * adminClient is deliberate and safe here: the table has RLS on, no policies
 * and no anon grants, so the service role is the only way in. This only ever
 * INSERTs a row built from Zod-validated input and reads nothing back, so the
 * elevated client exposes no data to the public caller.
 *
 * A repeat email is taken as a success without a second row: the visitor is on
 * the waitlist either way, and the form never confirms to a stranger whether
 * an address has signed up.
 */
async function saveWaitlistEntry(entry: SelectWaitlistEntry): Promise<void> {
  const { error } = await adminClient.from('stride_select_waitlist').insert({
    full_name: entry.fullName,
    email: entry.email,
    phone: entry.phone,
    instagram: entry.instagram,
    reason: entry.reason,
  })
  if (error && error.code !== UNIQUE_VIOLATION) throw new Error(error.message)
}

// Failures are returned rather than thrown. Next.js masks thrown server-action
// messages in production, and these have to reach the visitor verbatim.
export async function joinSelectWaitlistAction(
  _previous: SelectWaitlistState,
  formData: FormData,
): Promise<SelectWaitlistState> {
  // Pretend success, so a bot learns nothing about why it was ignored.
  if (formData.get(HONEYPOT_FIELD)) return { status: 'success' }

  const values: Record<SelectWaitlistField, string> = {
    fullName: String(formData.get('fullName') ?? ''),
    email: String(formData.get('email') ?? ''),
    phone: String(formData.get('phone') ?? ''),
    instagram: String(formData.get('instagram') ?? ''),
    reason: String(formData.get('reason') ?? ''),
  }
  const fail = (
    message: string,
    fieldErrors: Partial<Record<SelectWaitlistField, string>> = {},
  ): SelectWaitlistState => ({ status: 'error', message, fieldErrors, values })

  const limit = checkRateLimit(
    new Request('https://strideclub.in/stride-select', { headers: await headers() }),
    WAITLIST_LIMIT,
  )
  if (!limit.ok) {
    return fail(`Too many attempts. Please try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`)
  }

  const parsed = selectWaitlistSchema.safeParse(values)
  if (!parsed.success) {
    const fieldErrors: Partial<Record<SelectWaitlistField, string>> = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as SelectWaitlistField
      fieldErrors[field] ??= issue.message
    }
    return fail('Please fix the highlighted fields.', fieldErrors)
  }

  try {
    if (await isFlooded()) {
      return fail("We're getting a lot of requests right now. Please try again in a few minutes.")
    }
    await saveWaitlistEntry(parsed.data)
  } catch (err) {
    // The error only, never the entry, which is personal data.
    console.error('[stride-select] saving waitlist entry failed:', err instanceof Error ? err.message : 'unknown error')
    return fail('Something went wrong on our side. Please try again in a minute.')
  }

  return { status: 'success' }
}
