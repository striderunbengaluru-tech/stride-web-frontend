import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { z } from 'zod'
import { isPortalRole } from '@/types/auth'
import { checkInByRegistrationId, type CheckInResult } from '@/lib/check-in'

const EventIdSchema = z.string().trim().min(1, 'Event ID required').max(64)

const CheckInBodySchema = z.union([
  z.object({
    event_id: EventIdSchema,
    registration_id: z.string().trim().min(1).max(64),
  }),
  z.object({
    event_id: EventIdSchema,
    runner_tag: z.string().trim().toUpperCase()
      .regex(/^[A-Z0-9]{4}$/, 'Runner Tag must be exactly 4 characters'),
  }),
])

const FAILURE_STATUS: Record<Extract<CheckInResult, { ok: false }>['code'], number> = {
  'not-found': 404,
  'not-confirmed': 400,
  'window-closed': 409,
  already: 409,
  failed: 500,
}

async function checkInRegistration(registrationId: string, eventId: string) {
  const result = await checkInByRegistrationId(registrationId, { eventId, dedupRecentRepeat: false })
  if (!result.ok) {
    return NextResponse.json(
      { error: result.message, checkedInAt: result.checkedInAt },
      { status: FAILURE_STATUS[result.code] },
    )
  }
  return NextResponse.json({
    success: true,
    registrationId,
    checkedInAt: result.checkedInAt,
    attendeeName: result.attendeeName,
    eventName: result.eventName,
    runsCompleted: result.runsCompleted,
    countedTowardRuns: result.countedTowardRuns,
  })
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: adminUser } = await adminClient
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single()

  // ADMIN or a lead role. Check-in is the one admin surface run staff share, and this
  // route is its own entry point — the portal layout does not protect it.
  if (!isPortalRole(adminUser?.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const parsed = CheckInBodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' }, { status: 400 })
  }
  const { event_id: eventId } = parsed.data

  // The attendee list checks in by registration, so a runner with no tag can
  // still be checked in. The tag is only needed when it is typed in by hand.
  if ('registration_id' in parsed.data) {
    return checkInRegistration(parsed.data.registration_id, eventId)
  }
  const runnerTag = parsed.data.runner_tag

  // ── Enforce check-in window: open until 24h after end_date (or event_date if no end_date) ──
  // is_test_event comes along because it decides whether this check-in counts
  // toward the runner's total — see COUNTS_TOWARD_RUNS below.
  const { data: eventWindow } = await adminClient
    .from('events')
    .select('event_date, end_date, status, name, is_test_event')
    .eq('id', eventId)
    .single()

  if (!eventWindow || eventWindow.status !== 'PUBLISHED') {
    return NextResponse.json({ error: 'Event not found' }, { status: 404 })
  }

  const endTs = eventWindow.end_date ?? eventWindow.event_date
  if (endTs) {
    const closesAt = new Date(endTs).getTime() + 24 * 60 * 60 * 1000
    if (Date.now() > closesAt) {
      return NextResponse.json({ error: 'Check-in window has closed for this event' }, { status: 409 })
    }
  }

  // Look up the runner by their tag
  const { data: runner } = await adminClient
    .from('users')
    .select('id, full_name, runs_completed')
    .eq('runner_tag', runnerTag)
    .single()

  if (!runner) {
    return NextResponse.json({ error: 'No runner found with this tag' }, { status: 404 })
  }

  // Find their registration for this event
  const { data: registration } = await adminClient
    .from('event_registrations')
    .select('id, status, checked_in_at')
    .eq('user_id', runner.id)
    .eq('event_id', eventId)
    .single()

  if (!registration) {
    return NextResponse.json({ error: 'Runner is not registered for this event' }, { status: 404 })
  }

  if (registration.status !== 'CONFIRMED') {
    return NextResponse.json({ error: 'Registration is not confirmed' }, { status: 400 })
  }

  if (registration.checked_in_at) {
    return NextResponse.json(
      { error: 'Already checked in', checkedInAt: registration.checked_in_at },
      { status: 409 }
    )
  }

  const now = new Date().toISOString()
  const { error: updateError } = await adminClient
    .from('event_registrations')
    .update({ checked_in_at: now })
    .eq('id', registration.id)

  if (updateError) {
    console.error('[Check-in] update error', updateError)
    return NextResponse.json({ error: 'Check-in failed' }, { status: 500 })
  }

  // A test event exists to exercise this exact flow against real data, so the
  // check-in itself must succeed and be recorded. What it must NOT do is credit
  // the runner with a run: runs_completed drives the leaderboard and the
  // milestone tier, and a staging rehearsal is not a run anyone attended.
  const isTestEvent = eventWindow.is_test_event === true
  const newRunsCompleted = isTestEvent
    ? (runner.runs_completed ?? 0)
    : (runner.runs_completed ?? 0) + 1

  if (!isTestEvent) {
    await adminClient
      .from('users')
      .update({ runs_completed: newRunsCompleted })
      .eq('id', runner.id)
  }

  // Deliberately does NOT purge the leaderboard cache. Check-ins arrive in
  // bursts on run days, so a purge per check-in meant a full re-read of the
  // board for every scan — heaviest load at the worst moment. The new run count
  // surfaces at the board's next 3h window instead. See @/lib/leaderboard.

  return NextResponse.json({
    success: true,
    // The handle the undo route needs, so a mistaken check-in can be reversed
    // straight from the success panel without another lookup.
    registrationId: registration.id,
    checkedInAt: now,
    attendeeName: runner.full_name ?? 'Runner',
    eventName: eventWindow.name ?? '',
    runsCompleted: newRunsCompleted,
    /** False on a test event: checked in, but the run total is untouched. */
    countedTowardRuns: !isTestEvent,
  })
}
