'use server'

import { headers } from 'next/headers'
import { adminClient } from '@/lib/supabase/admin'
import { checkRateLimit, type RateLimitConfig } from '@/lib/rate-limit'
import {
  communityApplicationSchema,
  type CommunityApplication,
  type CommunityApplicationField,
} from '@/lib/validations/community-invite'

/**
 * Same two layers as the Slay form: an in-memory per-visitor limit, and a
 * site-wide cap counted in the database so it holds across every instance.
 */
const APPLY_LIMIT: RateLimitConfig = { limit: 5, windowMs: 10 * 60_000 }
const FLOOD_CAP = { max: 30, windowMs: 10 * 60_000 }

/** Bots fill every field; people never see this one. */
const HONEYPOT_FIELD = 'company'

export type CommunityApplyState =
  | { status: 'idle' }
  | { status: 'success' }
  | {
      status: 'error'
      message: string
      fieldErrors: Partial<Record<CommunityApplicationField, string>>
      /** What was submitted, so the form can refill itself — React resets it after every action. */
      values: Record<Exclude<CommunityApplicationField, 'rulesAccepted'>, string> & { rulesAccepted: boolean }
    }

/** Postgres unique_violation — this email or contact number has already applied. */
const UNIQUE_VIOLATION = '23505'
const DUPLICATE_EMAIL_MESSAGE = 'Your application has already been sent, and only one is allowed per email.'
const DUPLICATE_EMAIL_FIELD_ERROR = 'This email has already applied.'

/** The email index's key is lower(email), so "email" appears in the message or details; the phone index never does. */
function isDuplicateEmail(error: { message: string; details?: string | null }): boolean {
  return `${error.message} ${error.details ?? ''}`.toLowerCase().includes('email')
}

/** True when the site-wide cap is reached. Reads a count only — never row data. */
async function isFlooded(): Promise<boolean> {
  const since = new Date(Date.now() - FLOOD_CAP.windowMs).toISOString()
  const { count, error } = await adminClient
    .from('community_invites')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', since)
  if (error) throw new Error(error.message)
  return (count ?? 0) >= FLOOD_CAP.max
}

/**
 * Stores one application in public.community_invites (see
 * supabase-migrations/2026-12-08-community-invites.sql). adminClient is safe
 * here: the table has RLS on, no policies and no anon grants, and this only
 * INSERTs a row built from Zod-validated input — nothing is read back.
 *
 * The unique index on lower(email) is the existence check, so two simultaneous
 * submissions cannot both get through. A repeat contact number under a new email
 * is taken quietly as a success.
 */
async function saveApplication(application: CommunityApplication): Promise<'saved' | 'duplicate-email'> {
  const { error } = await adminClient.from('community_invites').insert({
    full_name: application.fullName,
    email: application.email,
    contact_number: application.contactNumber,
    instagram: application.instagram,
    goal: application.goal,
    rules_accepted: true,
  })
  if (!error) return 'saved'
  if (error.code !== UNIQUE_VIOLATION) throw new Error(error.message)
  return isDuplicateEmail(error) ? 'duplicate-email' : 'saved'
}

// Failures are returned rather than thrown — Next.js masks thrown server-action
// messages in production, and these have to reach the applicant verbatim.
export async function submitCommunityApplicationAction(
  _previous: CommunityApplyState,
  formData: FormData,
): Promise<CommunityApplyState> {
  // Pretend success, so a bot learns nothing about why it was ignored.
  if (formData.get(HONEYPOT_FIELD)) return { status: 'success' }

  const values = {
    fullName: String(formData.get('fullName') ?? ''),
    email: String(formData.get('email') ?? ''),
    contactNumber: String(formData.get('contactNumber') ?? ''),
    instagram: String(formData.get('instagram') ?? ''),
    goal: String(formData.get('goal') ?? ''),
    rulesAccepted: formData.get('rulesAccepted') === 'on',
  }
  const error = (message: string, fieldErrors: Partial<Record<CommunityApplicationField, string>> = {}): CommunityApplyState =>
    ({ status: 'error', message, fieldErrors, values })

  const limit = checkRateLimit(new Request('https://strideclub.in/join-whatsapp-community', { headers: await headers() }), APPLY_LIMIT)
  if (!limit.ok) return error(`Too many attempts. Please try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`)

  const parsed = communityApplicationSchema.safeParse({ ...values, rulesAccepted: formData.get('rulesAccepted') })
  if (!parsed.success) {
    const fieldErrors: Partial<Record<CommunityApplicationField, string>> = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as CommunityApplicationField
      fieldErrors[field] ??= issue.message
    }
    return error('Please fix the highlighted fields.', fieldErrors)
  }

  try {
    if (await isFlooded()) return error("We're getting a lot of applications right now. Please try again in a few minutes.")
    if ((await saveApplication(parsed.data)) === 'duplicate-email') {
      return error(DUPLICATE_EMAIL_MESSAGE, { email: DUPLICATE_EMAIL_FIELD_ERROR })
    }
  } catch (err) {
    // The error only — never the application, which is personal data.
    console.error('[community] saving application failed:', err instanceof Error ? err.message : 'unknown error')
    return error('Something went wrong on our side. Please try again in a minute.')
  }

  return { status: 'success' }
}
