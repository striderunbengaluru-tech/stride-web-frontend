'use server'

import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { revalidatePath, updateTag } from 'next/cache'
import { z } from 'zod'
import { nanoid } from 'nanoid'
import { sendConfirmationEmailOnce, sendPaymentDueEmailOnce, sendPendingRejectionEmails } from '@/lib/email/send-hooks'
import { adminClient } from '@/lib/supabase/admin'
import { requireAdmin, requireEventManager } from '@/lib/actions/require-admin'
import { canManageEventId } from '@/lib/auth/event-access'
import { withSaveNotice } from '@/lib/admin/save-notice'
import { firstFormIssue } from '@/lib/utils/form-issues'
import { storagePathsUnder } from '@/lib/utils/storage-paths'
import { parseUrlList, removeDroppedImages } from '@/lib/admin/image-cleanup'
import { EVENTS_TAG, eventTag, eventRegsTag } from '@/lib/data/events'
import { eventSchema, productSchema, additionalFieldSchema, eventPackageSchema, eventCouponSchema, EVENT_FIELD_ORDER, type EventActionResult } from '@/lib/validations/admin'
import { MAX_PACKAGES, MAX_COUPONS, hasSpotBudget, findAdditionalFieldProblem, type AdditionalField, type EventPackage } from '@/types/event'
import { validatePackageSpots, countRetiredSpots } from '@/lib/events/package-spots'
import { getSpotHolds } from '@/lib/events/spot-holds'
import { normaliseCouponCode } from '@/lib/events/coupons'
import { slugify } from '@/lib/utils/slug'
import { istLocalToUtcIso } from '@/lib/utils/ist'
import { isLastAdmin } from '@/lib/account/hard-delete'
import { ROLES, type Role } from '@/types/auth'

// Validates the JSON-encoded additional fields string from the form.
// Returns a canonical JSON string ('[]' on any error) — never blocks the save.
// Entries are validated one at a time on purpose: parsing the array as a whole
// meant a single malformed question (e.g. a dropdown saved with no options)
// silently wiped every other question on the event.
function sanitiseAdditionalFields(raw: string | undefined): string {
  if (!raw) return '[]'
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return '[]'
    const clean = parsed.flatMap(entry => {
      const result = additionalFieldSchema.safeParse(entry)
      return result.success ? [result.data] : []
    })
    return JSON.stringify(clean)
  } catch { return '[]' }
}

// sanitiseAdditionalFields drops any entry the schema rejects, so a question
// with an over-long label used to vanish on save with no error. Reject the whole
// save instead, with the same message the form shows.
function additionalFieldsError(raw: string | undefined): { error: string; field: string } | null {
  if (!raw) return null
  const unreadable = { error: 'The custom questions could not be read — reload and try again.', field: 'additionalFields' }
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return unreadable }
  if (!Array.isArray(parsed)) return unreadable
  for (const entry of parsed) {
    const result = additionalFieldSchema.safeParse(entry)
    if (result.success) continue
    const friendly = isAdditionalFieldShape(entry) ? findAdditionalFieldProblem([entry]) : null
    return { error: friendly ?? 'One of the custom questions is invalid — check its label, type and options.', field: 'additionalFields' }
  }
  return null
}

// Just enough shape for findAdditionalFieldProblem to read safely.
function isAdditionalFieldShape(entry: unknown): entry is AdditionalField {
  if (typeof entry !== 'object' || entry === null) return false
  const { label, type, options } = entry as Record<string, unknown>
  return typeof label === 'string' && typeof type === 'string'
    && (options === undefined || (Array.isArray(options) && options.every(o => typeof o === 'string')))
}

// Same contract as sanitiseAdditionalFields, including the per-entry validation:
// one malformed package must not wipe the rest. Capped at MAX_PACKAGES so a
// hand-posted form can't make the registration modal unusable.
function sanitisePackages(raw: string | undefined): string {
  if (!raw) return '[]'
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return '[]'
    const clean = parsed.flatMap(entry => {
      const result = eventPackageSchema.safeParse(entry)
      return result.success ? [result.data] : []
    })
    return JSON.stringify(clean.slice(0, MAX_PACKAGES))
  } catch { return '[]' }
}

// Enabling packages with nothing authored would leave the event unregisterable:
// the register route requires a selection, and there'd be nothing to select. So
// the flag can only be true when at least one package survived validation.
function packageColumns(
  rawPackages: string | undefined,
  enabled: boolean,
  multiSelect: boolean,
  progressive: boolean,
) {
  const packages = sanitisePackages(rawPackages)
  return {
    packages,
    packages_enabled: enabled && packages !== '[]',
    packages_multi_select: multiSelect,
    // Meaningless without tiers to advance through, so it cannot outlive them.
    packages_progressive: progressive && enabled && packages !== '[]',
  }
}

// ── Event action results ─────────────────────────────────────────────────────
// EventActionResult is declared in @/lib/validations/admin. Returning it rather
// than throwing is deliberate: Next.js masks thrown server-action messages in
// production, and these are messages the admin must be able to read.

function parsePackages(raw: string | null | undefined): EventPackage[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as EventPackage[]) : []
  } catch { return [] }
}

/**
 * How many spots each package has taken, keyed by package id. Read from the
 * `selected_packages` snapshots so it survives package renames and price edits.
 */
async function packageSpotsTaken(eventId: string): Promise<Record<string, number>> {
  const taken: Record<string, number> = {}
  for (const ids of await getSpotHolds(eventId)) {
    for (const id of ids) taken[id] = (taken[id] ?? 0) + 1
  }
  return taken
}

/**
 * Guards the two ways an edit can strand people who have already registered:
 * dropping the event's capacity below the confirmed head-count, or dropping a
 * package's spots below what that package has already sold.
 *
 * INCREASES ARE ALWAYS ALLOWED — including on a live, sold-out event. That is
 * the whole point: the club regularly opens more spots on a full run.
 */
async function validateCapacityReduction(
  eventId: string,
  nextCapacity: number,
  nextPackages: EventPackage[],
): Promise<{ error: string; field?: string } | null> {
  const { data: current } = await adminClient
    .from('events')
    .select('capacity, packages')
    .eq('id', eventId)
    .single()

  const currentCapacity = current?.capacity as number | null | undefined
  const currentPackages = parsePackages(current?.packages as string | null)

  const capacityDropped = currentCapacity == null || nextCapacity < currentCapacity
  const anyPackageDropped = nextPackages.some(next => {
    const before = currentPackages.find(p => p.id === next.id)
    if (!before || !hasSpotBudget(before)) return false
    return (next.spotsTotal ?? 0) < (before.spotsTotal ?? 0)
  })

  // Nothing shrank — skip the counting queries entirely.
  if (!capacityDropped && !anyPackageDropped) return null

  if (capacityDropped) {
    const { count } = await adminClient
      .from('event_registrations')
      .select('*', { count: 'exact', head: true })
      .eq('event_id', eventId)
      .eq('status', 'CONFIRMED')

    const confirmed = count ?? 0
    if (nextCapacity < confirmed) {
      return {
        error: `Capacity ${nextCapacity} is below the ${confirmed} ${confirmed === 1 ? 'runner' : 'runners'} already confirmed. Raise it, or cancel registrations first.`,
        field: 'capacity',
      }
    }
  }

  if (anyPackageDropped) {
    const taken = await packageSpotsTaken(eventId)
    for (const pkg of nextPackages) {
      const used = taken[pkg.id] ?? 0
      if (hasSpotBudget(pkg) && (pkg.spotsTotal ?? 0) < used) {
        return {
          error: `"${pkg.name}" already has ${used} ${used === 1 ? 'registration' : 'registrations'} — its spots can't go below that.`,
          field: 'packages',
        }
      }
    }
  }

  return null
}

// ── Events ───────────────────────────────────────────────────────────────────

// Event writes admit ADMIN and STRIDE_LEAD (requireEventManager); a stride lead
// may only touch stride-lead-created events, so every write but create re-checks the specific event
// with canManageEventId before reading or changing anything. Same message
// whether the event is missing or merely not theirs — a lead learns nothing
// about admin events from it.
const EVENT_NOT_MANAGEABLE = 'That event doesn’t exist or isn’t one you can manage.'

// Signature note: `_prev` is useActionState's previous-state argument. The form
// binds these with useActionState so a rejection can reach the UI as a toast
// without a page reload — the old redirect-with-?slug_error round trip threw
// away unsaved markdown and freshly uploaded banners.
export async function createEventAction(_prev: EventActionResult, formData: FormData): Promise<EventActionResult> {
  const { actorName, role } = await requireEventManager()

  const raw = Object.fromEntries(formData)
  const parsed = eventSchema.safeParse(raw)
  if (!parsed.success) return firstFormIssue(parsed.error.issues, EVENT_FIELD_ORDER)

  const { name, eventDate, endDate, locationUrl, postRunLocation, postRunLocationUrl, stravaRouteUrl, priceRupees, confirmationText, termsText, bannerImages, additionalFields, packages, packagesEnabled, packagesMultiSelect, packagesProgressive, distanceKm, difficulty, showSpotsLeft, isTestEvent, isSlayEvent, inviteOnly, registrationsClosed, confirmationEmailEnabled, termsPrechecked, couponsEnabled, ...rest } = parsed.data

  const fieldsError = additionalFieldsError(additionalFields)
  if (fieldsError) return fieldsError

  // A new event has no registrations, so nothing is retired yet.
  const spotsProblem = validatePackageSpots(parsePackages(packages), rest.capacity, packagesEnabled)
  if (spotsProblem) return { error: spotsProblem.message, field: spotsProblem.field }

  const id = nanoid()
  const slug = slugify(name)

  const { data: existing } = await adminClient
    .from('events')
    .select('id')
    .eq('slug', slug)
    .maybeSingle()

  if (existing) {
    return { error: `"${name}" is already taken — try a more specific name.`, field: 'name' }
  }

  await adminClient.from('events').insert({
    id,
    name,
    slug,
    // The form posts a bare wall clock; the admin means IST. new Date() on it
    // would read it as server-local (UTC on Vercel) and shift the run 5h30 late.
    event_date: istLocalToUtcIso(eventDate),
    end_date: istLocalToUtcIso(endDate),
    location_url: locationUrl || null,
    post_run_location: postRunLocation?.trim() || null,
    post_run_location_url: postRunLocationUrl || null,
    strava_route_url: stravaRouteUrl || null,
    price_paise: Math.round((priceRupees ?? 0) * 100),
    confirmation_text: confirmationText || null,
    terms_and_conditions: termsText || null,
    terms_prechecked: termsPrechecked,
    banner_images: bannerImages ?? '[]',
    additional_fields: sanitiseAdditionalFields(additionalFields),
    ...packageColumns(packages, packagesEnabled, packagesMultiSelect, packagesProgressive),
    distance_km: distanceKm ?? null,
    difficulty: difficulty?.trim() || null,
    show_spots_left: showSpotsLeft,
    is_test_event: isTestEvent,
    is_slay_event: isSlayEvent,
    invite_only: inviteOnly,
    registrations_closed: registrationsClosed,
    confirmation_email_enabled: confirmationEmailEnabled,
    coupons_enabled: couponsEnabled,
    ...rest,
    // AFTER the spread, deliberately. Both actions spread parsed form data
    // straight into the row, so attribution set before it could be overridden
    // by a hand-posted field of the same name.
    created_by: actorName,
    updated_by: actorName,
    // Ownership, stamped once and never updated. A stride lead's event is one
    // every stride lead may manage; an ADMIN's is invisible to leads.
    owner_role: role,
  })

  revalidateEventCaches(slug)
  redirect(withSaveNotice('/admin/events', 'event-created'))
}

// Purge every cache layer that serves event data: the tag-cached reads in
// src/lib/data/events.ts and the ISR'd /events listing page.
function revalidateEventCaches(slug: string | null) {
  // updateTag, not revalidateTag(tag, 'max'). They are not the same thing and
  // the difference is visible to admins: 'max' is a stale-while-revalidate
  // profile, so the tagged read keeps serving its old value and refreshes in
  // the background. revalidatePath below would then re-render the page against
  // that stale value and cache the result, and the edit only surfaced when the
  // page's own ISR window elapsed -- measured at 20-30 seconds on a preview
  // deploy. updateTag expires the entry outright, so the very next render reads
  // through to the database.
  //
  // These are Server Actions, which is the only context updateTag allows. The
  // registration route handlers cannot use it and pass an explicit
  // { expire: 0 } profile instead.
  updateTag(EVENTS_TAG)
  if (slug) {
    updateTag(eventTag(slug))
    revalidatePath(`/events/${slug}`)
  }
  revalidatePath('/events')
  // The homepage renders <UpNextSection/>. Its data is tag-cached but the page
  // HTML is not, so without this a freshly toggled event keeps its old badge
  // state up top until the homepage's own ISR window elapses.
  revalidatePath('/')
}

export async function updateEventAction(id: string, _prev: EventActionResult, formData: FormData): Promise<EventActionResult> {
  const { actorName, role } = await requireEventManager()
  if (!(await canManageEventId(role, id))) return { error: EVENT_NOT_MANAGEABLE }

  const raw = Object.fromEntries(formData)
  const parsed = eventSchema.safeParse(raw)
  if (!parsed.success) return firstFormIssue(parsed.error.issues, EVENT_FIELD_ORDER)

  const { name, eventDate, endDate, locationUrl, postRunLocation, postRunLocationUrl, stravaRouteUrl, priceRupees, confirmationText, termsText, bannerImages, additionalFields, packages, packagesEnabled, packagesMultiSelect, packagesProgressive, distanceKm, difficulty, showSpotsLeft, isTestEvent, isSlayEvent, inviteOnly, registrationsClosed, confirmationEmailEnabled, termsPrechecked, couponsEnabled, capacity, ...rest } = parsed.data

  const fieldsError = additionalFieldsError(additionalFields)
  if (fieldsError) return fieldsError

  // Spots sold by packages the admin has since deleted still count against
  // capacity, so the remaining packages must add up to what is left.
  const nextPackages = parsePackages(packages)
  const retiredSpots = packagesEnabled ? countRetiredSpots(await getSpotHolds(id), nextPackages) : 0
  const spotsProblem = validatePackageSpots(nextPackages, capacity, packagesEnabled, retiredSpots)
  if (spotsProblem) return { error: spotsProblem.message, field: spotsProblem.field }

  const packageColumnValues = packageColumns(packages, packagesEnabled, packagesMultiSelect, packagesProgressive)

  const reduction = await validateCapacityReduction(
    id,
    capacity,
    packageColumnValues.packages_enabled ? parsePackages(packageColumnValues.packages) : [],
  )
  if (reduction) return reduction

  // Read before the write: once the row is updated, the banners it used to
  // hold are no longer knowable, and their files can only be cleaned up then.
  const { data: existing } = await adminClient.from('events').select('banner_images').eq('id', id).single()
  const nextBannerImages = bannerImages ?? '[]'

  const { data: updated, error: updateError } = await adminClient.from('events').update({
    name,
    // The form posts a bare wall clock; the admin means IST. new Date() on it
    // would read it as server-local (UTC on Vercel) and shift the run 5h30 late.
    event_date: istLocalToUtcIso(eventDate),
    end_date: istLocalToUtcIso(endDate),
    location_url: locationUrl || null,
    post_run_location: postRunLocation?.trim() || null,
    post_run_location_url: postRunLocationUrl || null,
    strava_route_url: stravaRouteUrl || null,
    price_paise: Math.round((priceRupees ?? 0) * 100),
    confirmation_text: confirmationText || null,
    terms_and_conditions: termsText || null,
    terms_prechecked: termsPrechecked,
    banner_images: nextBannerImages,
    additional_fields: sanitiseAdditionalFields(additionalFields),
    ...packageColumnValues,
    capacity,
    distance_km: distanceKm ?? null,
    difficulty: difficulty?.trim() || null,
    show_spots_left: showSpotsLeft,
    is_test_event: isTestEvent,
    is_slay_event: isSlayEvent,
    invite_only: inviteOnly,
    registrations_closed: registrationsClosed,
    confirmation_email_enabled: confirmationEmailEnabled,
    coupons_enabled: couponsEnabled,
    updated_at: new Date().toISOString(),
    ...rest,
    // After the spread — see the note in createEventAction.
    updated_by: actorName,
  }).eq('id', id).select('slug').single()
  if (updateError) {
    console.error('[updateEventAction]', updateError.message)
    return { error: 'Could not save the event. Please try again.' }
  }

  // Only now that the event no longer points at them.
  await removeDroppedImages('event', parseUrlList(existing?.banner_images), parseUrlList(nextBannerImages))

  // Spots-left, the register route's capacity read and the packages the modal
  // offers all come from cached event reads — purge them so a capacity increase
  // is visible to runners immediately rather than up to 60s later.
  revalidateEventCaches(updated?.slug ?? null)
  updateTag(eventRegsTag(id))
  redirect(withSaveNotice('/admin/events', 'event-updated'))
}

export async function deleteEventAction(id: string): Promise<void> {
  const { role } = await requireEventManager()
  // Refused quietly: the button only renders on events the viewer can manage,
  // so reaching here otherwise means a hand-crafted call.
  if (!(await canManageEventId(role, id))) redirect('/admin/events')

  // Fetch banner images (for storage cleanup) and slug (for cache purge)
  // before deleting the row
  const { data: event } = await adminClient
    .from('events')
    .select('banner_images, slug')
    .eq('id', id)
    .single()

  const bannerUrls: string[] = (() => {
    try { return JSON.parse(event?.banner_images ?? '[]') as string[] }
    catch { return [] }
  })()

  const storagePaths = storagePathsUnder('event', bannerUrls)

  if (storagePaths.length > 0) {
    await adminClient.storage.from('stride-assets').remove(storagePaths)
  }

  await adminClient.from('events').delete().eq('id', id)
  revalidateEventCaches(event?.slug ?? null)
  redirect('/admin/events')
}

// ── Registrations (invite-only decisions) ────────────────────────────────────

/**
 * Most ids a single decision may carry.
 *
 * Not arbitrary: each approval fans out one Brevo send, and an unbounded batch
 * risks the function timing out mid-fan-out — which leaves rows confirmed and
 * un-emailed. The client paginates larger selections into successive calls.
 */
const MAX_DECISION_IDS = 50

export type DecisionResult =
  | {
      ok: true
      /** Ids this call actually moved. Only these are emailed. */
      decided: string[]
      /** Subset of `decided` that is now AWAITING_PAYMENT (paid event). Approve only. */
      awaitingPayment: string[]
      /** Left alone because someone else got there first. */
      alreadyDecided: string[]
      /** APPLIED, but the event ran out of seats. Approve only. */
      skippedCapacity: string[]
      capacity: number | null
      confirmedAfter: number
    }
  | { ok: false; error: string }

type Preflight =
  | { ok: false; error: string }
  | { ok: true; actorName: string; ids: string[] }

/** Shared guard: admin or lead session that may manage this event, then a sane, deduped id list scoped to it. */
async function decisionPreflight(eventId: string, ids: string[]): Promise<Preflight> {
  const { actorName, role } = await requireEventManager()

  if (typeof eventId !== 'string' || !eventId.trim()) {
    return { ok: false, error: 'Missing event.' }
  }
  if (!(await canManageEventId(role, eventId))) return { ok: false, error: EVENT_NOT_MANAGEABLE }

  const clean = [...new Set((Array.isArray(ids) ? ids : []).filter(
    (id): id is string => typeof id === 'string' && id.trim().length > 0,
  ))]

  if (clean.length === 0) return { ok: false, error: 'Nothing selected.' }
  if (clean.length > MAX_DECISION_IDS) {
    return { ok: false, error: `Select at most ${MAX_DECISION_IDS} applications at a time.` }
  }

  return { ok: true, actorName, ids: clean }
}

/** Slug + live confirmed count, for the cache purge and the toast copy. */
async function eventDecisionContext(eventId: string) {
  const [{ data: event }, { count }] = await Promise.all([
    adminClient.from('events').select('slug, capacity').eq('id', eventId).maybeSingle(),
    adminClient
      .from('event_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', eventId)
      .in('status', ['CONFIRMED', 'AWAITING_PAYMENT']),
  ])

  return {
    slug: (event?.slug as string | null) ?? null,
    capacity: (event?.capacity as number | null) ?? null,
    confirmed: count ?? 0,
  }
}

/**
 * Approve invite-only applications in bulk and send each one the selection
 * email.
 *
 * `eventId` is a required parameter rather than something derived from the ids:
 * the capacity budget is per event, and a list spanning two events could not be
 * capped correctly. The cap itself lives in the `approve_registrations` SQL
 * function, under the event row lock — doing it here would reintroduce the
 * read-then-write race the schema already closes for registration and payment.
 */
export async function approveRegistrationsAction(eventId: string, ids: string[]): Promise<DecisionResult> {
  const pre = await decisionPreflight(eventId, ids)
  if (!pre.ok) return pre

  const { data, error } = await adminClient.rpc('approve_registrations', {
    p_event_id: eventId,
    p_registration_ids: pre.ids,
    p_decided_by: pre.actorName,
  })

  if (error) {
    console.error('[Admin] approve_registrations failed', error)
    return { ok: false, error: 'Could not approve those applications. Please try again.' }
  }

  const rows = (data ?? []) as { registration_id: string; outcome: string }[]
  const withOutcome = (outcome: string) =>
    rows.filter(r => r.outcome === outcome).map(r => r.registration_id)

  // These arrive uniformly for every id — the whole batch was refused.
  const blocked = rows[0]?.outcome
  if (blocked === 'EVENT_NOT_FOUND') return { ok: false, error: 'That event no longer exists.' }
  if (blocked === 'EVENT_NOT_PUBLISHED') return { ok: false, error: 'Publish the event before approving applications.' }
  if (blocked === 'EVENT_CONCLUDED') return { ok: false, error: 'This run has already happened — approving would email a ticket for a finished event.' }

  const approved = withOutcome('APPROVED')
  const awaitingPayment = withOutcome('APPROVED_PAYMENT_DUE')
  const context = await eventDecisionContext(eventId)

  // Purged synchronously: an after() callback runs once the response is gone,
  // so the admin's next read would still see the stale confirmed count.
  updateTag(eventRegsTag(eventId))
  if (context.slug) revalidatePath(`/events/${context.slug}`)
  revalidatePath('/admin/events')

  // Only ids THIS call promoted. Free approvals get the ticket ("selected")
  // mail; paid ones get the pay-to-confirm mail and their ticket after payment.
  // Chunked so a 50-row approve doesn't hammer Brevo at once.
  const sends: (() => Promise<void>)[] = [
    ...approved.map(id => () => sendConfirmationEmailOnce(id, 'selected')),
    ...awaitingPayment.map(id => () => sendPaymentDueEmailOnce(id)),
  ]
  if (sends.length > 0) {
    after(async () => {
      for (let i = 0; i < sends.length; i += 5) {
        await Promise.allSettled(sends.slice(i, i + 5).map(send => send()))
      }
    })
  }

  return {
    ok: true,
    decided: [...approved, ...awaitingPayment],
    awaitingPayment,
    alreadyDecided: [...withOutcome('ALREADY_CONFIRMED'), ...withOutcome('NOT_APPLIED'), ...withOutcome('NOT_FOUND')],
    skippedCapacity: withOutcome('CAPACITY_FULL'),
    capacity: context.capacity,
    confirmedAfter: context.confirmed,
  }
}

const WHATSAPP_URL_ENV = 'STRIDE_COMMUNITY_WHATSAPP_URL'
const WHATSAPP_INVITE_PREFIX = 'https://chat.whatsapp.com/'

/**
 * Reject invite-only applications in bulk and send each one the "not selected"
 * email, which points them at the WhatsApp community for the next run.
 *
 * No SQL function needed: rejection touches no shared budget, so one
 * conditional UPDATE is already atomic. `.eq('status','APPLIED')` is the whole
 * story — it makes this a compare-and-swap, so a row another admin approved a
 * moment earlier is left alone rather than clobbered.
 *
 * Deliberately cannot un-approve a CONFIRMED row: the ticket email has gone out
 * and a wallet pass may already be on the runner's phone.
 *
 * The WhatsApp link is checked BEFORE anything is rejected. Rejecting first and
 * finding the link missing afterwards would leave applicants turned down with
 * no mail and no way for the admin to tell.
 */
export async function rejectRegistrationsAction(eventId: string, ids: string[]): Promise<DecisionResult> {
  const pre = await decisionPreflight(eventId, ids)
  if (!pre.ok) return pre

  const whatsappUrl = process.env[WHATSAPP_URL_ENV]?.trim()
  if (!whatsappUrl?.startsWith(WHATSAPP_INVITE_PREFIX)) {
    return { ok: false, error: `The Stride WhatsApp invite link isn't configured, so rejection emails can't be sent. Set ${WHATSAPP_URL_ENV} in Vercel, then try again.` }
  }

  const now = new Date().toISOString()
  const { data, error } = await adminClient
    .from('event_registrations')
    .update({ status: 'REJECTED', decided_at: now, decided_by: pre.actorName, updated_at: now })
    .eq('event_id', eventId)
    .in('id', pre.ids)
    .eq('status', 'APPLIED')
    .select('id')

  if (error) {
    console.error('[Admin] reject registrations failed', error)
    return { ok: false, error: 'Could not reject those applications. Please try again.' }
  }

  const rejected = (data ?? []).map(r => r.id as string)
  const rejectedSet = new Set(rejected)

  // No eventRegsTag purge: rejecting changes no confirmed count and frees no
  // package spot, so nothing the public event page caches has moved.
  revalidatePath('/admin/events')

  const context = await eventDecisionContext(eventId)

  // A sweep rather than a list of this call's ids: it also retries any earlier
  // rejection on this event whose mail Brevo refused. Each send is claimed on
  // `rejection_email_sent_at`, so nobody is mailed twice.
  if (rejected.length > 0) {
    after(() => sendPendingRejectionEmails(eventId, whatsappUrl))
  }

  return {
    ok: true,
    decided: rejected,
    awaitingPayment: [],
    alreadyDecided: pre.ids.filter(id => !rejectedSet.has(id)),
    skippedCapacity: [],
    capacity: context.capacity,
    confirmedAfter: context.confirmed,
  }
}

/**
 * Take back an approval nobody paid for. AWAITING_PAYMENT → APPLIED, which
 * frees the seat and puts the runner back in the review queue, where the
 * existing Reject can turn them down.
 *
 * Compare-and-swap on status, same as reject: a runner who paid a moment ago
 * is CONFIRMED and is left alone. Clears the order id and the payment-due
 * claim, so a re-approval issues a fresh order and a fresh mail.
 */
export async function revokeApprovalsAction(eventId: string, ids: string[]): Promise<DecisionResult> {
  const pre = await decisionPreflight(eventId, ids)
  if (!pre.ok) return pre

  const now = new Date().toISOString()
  const { data, error } = await adminClient
    .from('event_registrations')
    .update({
      status: 'APPLIED',
      amount_due_paise: 0,
      razorpay_order_id: null,
      payment_due_email_sent_at: null,
      decided_at: now,
      decided_by: pre.actorName,
      updated_at: now,
    })
    .eq('event_id', eventId)
    .in('id', pre.ids)
    .eq('status', 'AWAITING_PAYMENT')
    .select('id')

  if (error) {
    console.error('[Admin] revoke approvals failed', error)
    return { ok: false, error: 'Could not revoke those approvals. Please try again.' }
  }

  const revoked = (data ?? []).map(r => r.id as string)
  const revokedSet = new Set(revoked)

  // A seat came free, so the public spots-left figure moved.
  updateTag(eventRegsTag(eventId))
  const context = await eventDecisionContext(eventId)
  if (context.slug) revalidatePath(`/events/${context.slug}`)
  revalidatePath('/admin/events')

  return {
    ok: true,
    decided: revoked,
    awaitingPayment: [],
    alreadyDecided: pre.ids.filter(id => !revokedSet.has(id)),
    skippedCapacity: [],
    capacity: context.capacity,
    confirmedAfter: context.confirmed,
  }
}

// ── Products ─────────────────────────────────────────────────────────────────

export async function createProductAction(formData: FormData): Promise<void> {
  await requireAdmin()

  const raw = Object.fromEntries(formData)
  const parsed = productSchema.safeParse(raw)
  if (!parsed.success) return

  const { pricePaise, imageUrl, ...rest } = parsed.data
  const id = nanoid()
  const slug = slugify(parsed.data.name)

  await adminClient.from('products').insert({
    id,
    slug,
    price_paise: pricePaise,
    image_url: imageUrl || null,
    ...rest,
  })

  redirect('/admin/products')
}

export async function updateProductAction(id: string, formData: FormData): Promise<void> {
  await requireAdmin()

  const raw = Object.fromEntries(formData)
  const parsed = productSchema.safeParse(raw)
  if (!parsed.success) return

  const { pricePaise, imageUrl, ...rest } = parsed.data

  await adminClient.from('products').update({
    price_paise: pricePaise,
    image_url: imageUrl || null,
    updated_at: new Date().toISOString(),
    ...rest,
  }).eq('id', id)

  redirect('/admin/products')
}

export async function deleteProductAction(id: string): Promise<void> {
  await requireAdmin()
  await adminClient.from('products').delete().eq('id', id)
  redirect('/admin/products')
}

// ── Users ─────────────────────────────────────────────────────────────────────

const ASSIGNABLE_ROLES: readonly Role[] = [ROLES.GUEST, ROLES.MEMBER, ROLES.CHECKIN_LEAD, ROLES.STRIDE_LEAD, ROLES.ADMIN]

// Returns { error } instead of throwing — Next.js masks thrown server-action
// error messages in production, and the last-admin refusal must be readable.
export async function updateUserRoleAction(userId: string, role: string): Promise<{ error: string } | void> {
  await requireAdmin()

  if (!ASSIGNABLE_ROLES.includes(role as Role)) return

  // The club must always keep at least one administrator. A lead role does not
  // satisfy this — a lead cannot reach the users page to promote anyone, so demoting
  // the last admin to lead would lock the club out of its own portal.
  if (role !== 'ADMIN' && await isLastAdmin(userId)) {
    return { error: 'This is the only admin account. Promote another member to admin before removing this one.' }
  }

  await adminClient.from('users').update({
    role,
    updated_at: new Date().toISOString(),
  }).eq('id', userId)

  redirect('/admin/users')
}

const blacklistInputSchema = z.object({
  userId: z.string().min(1).max(128),
  blacklisted: z.boolean(),
})

/**
 * Blacklists a user, or lifts it. A blacklisted user keeps every registration
 * they already hold and cannot start a new one — POST /api/events/register
 * reads the flag fresh on each attempt, so this takes effect at once and
 * lifting it needs nothing else undone.
 */
export async function setUserBlacklistAction(userId: string, blacklisted: boolean): Promise<{ error: string } | void> {
  await requireAdmin()

  const parsed = blacklistInputSchema.safeParse({ userId, blacklisted })
  if (!parsed.success) return { error: 'Could not update this user. Refresh and try again.' }

  const { data, error } = await adminClient
    .from('users')
    .update({ is_blacklisted: parsed.data.blacklisted, updated_at: new Date().toISOString() })
    .eq('id', parsed.data.userId)
    .select('id')
    .maybeSingle()

  if (error) {
    console.error('[setUserBlacklistAction] update failed:', error.message)
    return { error: 'Could not update this user. Please try again.' }
  }
  if (!data) return { error: 'This user no longer exists. Refresh the page.' }

  revalidatePath('/admin/users')
}

// ── Event coupons ────────────────────────────────────────────────────────────
// Coupons are rows in event_coupons, not a JSON column on the event, so each of
// these acts on its own. That is what makes a revoke instant: the admin flips
// one switch and the next registration attempt reads the new value, with no
// event re-save and no chance of two admins overwriting each other's list.
//
// The table has RLS enabled with no policies, so these actions (via adminClient,
// which bypasses RLS) are the only way to read or write it.

export type CouponActionResult = { error: string } | void

/** The slug is needed to purge the event page's caches after any coupon write. */
/** The coupon's event, or null when the coupon (or its event) is gone. */
async function eventForCoupon(couponId: string): Promise<{ id: string; slug: string | null } | null> {
  const { data } = await adminClient
    .from('event_coupons')
    .select('event_id')
    .eq('id', couponId)
    .maybeSingle()
  if (!data?.event_id) return null

  const { data: event } = await adminClient
    .from('events')
    .select('id, slug')
    .eq('id', data.event_id)
    .maybeSingle()
  return event ? { id: event.id as string, slug: (event.slug as string | null) ?? null } : null
}

export async function upsertEventCouponAction(
  eventId: string,
  input: { id?: string; code: string; percent: number },
): Promise<CouponActionResult> {
  const { role } = await requireEventManager()
  if (!(await canManageEventId(role, eventId))) return { error: EVENT_NOT_MANAGEABLE }

  const parsed = eventCouponSchema.safeParse(input)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'That coupon is not valid.' }
  }
  const { id, code, percent } = parsed.data

  const { data: event } = await adminClient
    .from('events')
    .select('slug')
    .eq('id', eventId)
    .maybeSingle()
  if (!event) return { error: 'That event no longer exists.' }

  // Cap the list rather than let it grow unbounded — the admin editor renders
  // every row, and a runaway list is unreviewable. Only checked when adding.
  if (!id) {
    const { count } = await adminClient
      .from('event_coupons')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', eventId)
    if ((count ?? 0) >= MAX_COUPONS) {
      return { error: `An event can have at most ${MAX_COUPONS} coupons.` }
    }
  }

  // Stored upper-cased so the list reads consistently and matches how the
  // unique (event_id, upper(code)) index compares.
  const row = {
    event_id: eventId,
    code: normaliseCouponCode(code),
    percent,
    updated_at: new Date().toISOString(),
  }

  const { error } = id
    // Scoped to the event as well as the id: the ownership check above was on
    // `eventId`, so a coupon id from another event must match nothing here.
    ? await adminClient.from('event_coupons').update(row).eq('id', id).eq('event_id', eventId)
    : await adminClient.from('event_coupons').insert({ ...row, id: nanoid(), active: true })

  if (error) {
    // 23505 is unique_violation — the event already has this code. Reported as a
    // message the admin can act on rather than a generic failure.
    if (error.code === '23505') {
      return { error: `This event already has a coupon called ${normaliseCouponCode(code)}.` }
    }
    console.error('[Coupons] Save failed', error)
    return { error: 'Could not save that coupon. Please try again.' }
  }

  revalidateEventCaches(event.slug)
  revalidatePath(`/admin/events/${eventId}/edit`)
}

/**
 * The revoke switch. Turning a coupon off stops it working on the very next
 * attempt: both the validate endpoint and the register route re-read this row
 * with no caching, so a member holding an applied coupon in an open modal is
 * refused at submit rather than charged the discounted amount.
 */
export async function setCouponActiveAction(
  couponId: string,
  active: boolean,
): Promise<CouponActionResult> {
  const { role } = await requireEventManager()
  const event = await eventForCoupon(couponId)
  if (!event || !(await canManageEventId(role, event.id))) return { error: EVENT_NOT_MANAGEABLE }
  const slug = event.slug

  const { error } = await adminClient
    .from('event_coupons')
    .update({ active, updated_at: new Date().toISOString() })
    .eq('id', couponId)

  if (error) {
    console.error('[Coupons] Toggle failed', error)
    return { error: `Could not ${active ? 'enable' : 'revoke'} that coupon. Please try again.` }
  }

  revalidateEventCaches(slug)
  revalidatePath('/admin/events')
}

/**
 * Removes a coupon outright. Registrations that already redeemed it keep their
 * snapshot — coupon_code, coupon_percent and discount_paise live on the
 * registration row, not here, so deleting a coupon never rewrites a receipt.
 */
export async function deleteEventCouponAction(couponId: string): Promise<CouponActionResult> {
  const { role } = await requireEventManager()
  const event = await eventForCoupon(couponId)
  if (!event || !(await canManageEventId(role, event.id))) return { error: EVENT_NOT_MANAGEABLE }
  const slug = event.slug

  const { error } = await adminClient.from('event_coupons').delete().eq('id', couponId)
  if (error) {
    console.error('[Coupons] Delete failed', error)
    return { error: 'Could not delete that coupon. Please try again.' }
  }

  revalidateEventCaches(slug)
  revalidatePath('/admin/events')
}
