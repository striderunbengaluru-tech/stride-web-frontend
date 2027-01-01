// Three per-runner signals for the admin panel, derived from registrations:
//
//   Show-up rate — check-ins ÷ sign-ups, so an admin choosing who to let into
//                  an invite-only run can favour runners who actually turn up.
//   Paid user    — has paid for at least one event, ever.
//   Run recency  — how long ago the runner last checked in to a run, as one
//                  of four bands, so a lapsed regular is visible at a glance.
//
// Pure functions, no I/O: the Events and Users pages already read every
// registration, so they pass their rows in rather than paying for another scan.
// The definitions live here and nowhere else — change a rule once and the
// badges, filters and sorts on every admin screen move together.

/** Below this many sign-ups a percentage is noise (1 of 1 reads as 100%). */
export const MIN_SIGNUPS_FOR_RATE = 2

/** The only status that is a real sign-up: a seat the runner held and could have used. */
const SIGNUP_STATUS = 'CONFIRMED'

export type UserStats = {
  /** Confirmed registrations for events that have finished (test and cancelled events excluded). */
  signups: number
  /** How many of those the runner checked in to. */
  checkIns: number
  /** Has a confirmed registration with money actually captured. */
  paid: boolean
  /** How many confirmed registrations had money captured. */
  paidEvents: number
  /** Every confirmed registration, paid or free, upcoming or finished (test events excluded). */
  confirmedEvents: number
  /** Their most recent check-in at a non-test event (ISO), or null if they have never run. */
  lastRunAt: string | null
}

export const NO_STATS: UserStats = { signups: 0, checkIns: 0, paid: false, paidEvents: 0, confirmedEvents: 0, lastRunAt: null }

export type StatsRegistration = {
  user_id: string
  event_id: string
  status: string
  checked_in_at: string | null
  amount_paid_paise: number | null
}

export type StatsEvent = {
  id: string
  status: string | null
  event_date: string | null
  end_date: string | null
  is_test_event: boolean | null
}

/** An event counts towards the rate once it is over — before that nobody could have checked in. */
function isOver(event: StatsEvent, now: number): boolean {
  const end = Date.parse(event.end_date ?? event.event_date ?? '')
  return Number.isFinite(end) && end < now
}

/**
 * Per-user stats over every registration.
 *
 * Sign-up = a CONFIRMED registration for a finished, non-test, non-cancelled
 * event. Applications, rejections, abandoned carts and cancellations are not
 * seats the runner failed to use, and an upcoming event cannot have a check-in
 * yet, so none of them belong in the denominator. A check-in always counts,
 * even if the event's end time has not passed yet.
 *
 * Paid = CONFIRMED with `amount_paid_paise > 0` on a non-test event. That
 * column is only ever written by `confirm_registration` after Razorpay reports
 * the payment captured, so an order that was merely created never qualifies.
 */
export function computeUserStats(
  registrations: readonly StatsRegistration[],
  events: readonly StatsEvent[],
  now: number = Date.now(),
): Map<string, UserStats> {
  const eventById = new Map(events.map(e => [e.id, e]))
  const stats = new Map<string, UserStats>()

  for (const reg of registrations) {
    if (reg.status !== SIGNUP_STATUS) continue
    const event = eventById.get(reg.event_id)
    if (!event || event.is_test_event === true) continue

    const entry = stats.get(reg.user_id) ?? { ...NO_STATS }
    entry.confirmedEvents += 1
    if ((reg.amount_paid_paise ?? 0) > 0) {
      entry.paid = true
      entry.paidEvents += 1
    }

    const checkedIn = Boolean(reg.checked_in_at)
    // ISO timestamps from one column compare correctly as strings.
    if (reg.checked_in_at && (entry.lastRunAt === null || reg.checked_in_at > entry.lastRunAt)) {
      entry.lastRunAt = reg.checked_in_at
    }
    if (event.status !== 'CANCELLED' && (checkedIn || isOver(event, now))) {
      entry.signups += 1
      if (checkedIn) entry.checkIns += 1
    }
    stats.set(reg.user_id, entry)
  }

  return stats
}

/** Whole-number show-up percentage, or null when there are too few sign-ups to judge. */
export function showUpPercent(stats: Pick<UserStats, 'signups' | 'checkIns'>): number | null {
  if (stats.signups < MIN_SIGNUPS_FOR_RATE) return null
  return Math.round((stats.checkIns / stats.signups) * 100)
}

/**
 * Filter bands, best first. A boundary value belongs to the band it starts:
 * exactly 80% is "80–100%", exactly 60% is "60–80%", and so on. Bands are cut
 * on the rounded percentage, so a runner shown as 80% is always found under
 * 80–100%.
 */
export const SHOW_UP_BUCKETS = [
  { key: '80', label: '80–100%', min: 80 },
  { key: '60', label: '60–80%', min: 60 },
  { key: '40', label: '40–60%', min: 40 },
  { key: '20', label: '20–40%', min: 20 },
  { key: '0', label: '0–20%', min: 0 },
] as const

/** Bucket key for runners with too few sign-ups for a rate. */
export const SHOW_UP_NA = 'na'
export const SHOW_UP_NA_LABEL = 'NA (under 2 sign-ups)'

export type ShowUpBucketKey = (typeof SHOW_UP_BUCKETS)[number]['key'] | typeof SHOW_UP_NA

export function showUpBucket(stats: Pick<UserStats, 'signups' | 'checkIns'>): ShowUpBucketKey {
  const percent = showUpPercent(stats)
  if (percent === null) return SHOW_UP_NA
  return SHOW_UP_BUCKETS.find(b => percent >= b.min)?.key ?? '0'
}

export function showUpBucketLabel(key: string): string {
  if (key === SHOW_UP_NA) return SHOW_UP_NA_LABEL
  return SHOW_UP_BUCKETS.find(b => b.key === key)?.label ?? key
}

/** Sort helper: rated runners by percentage, unrated ones last in either direction. */
export function compareShowUp(
  a: Pick<UserStats, 'signups' | 'checkIns'>,
  b: Pick<UserStats, 'signups' | 'checkIns'>,
  direction: 'asc' | 'desc',
): number {
  const x = showUpPercent(a)
  const y = showUpPercent(b)
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
  // Same rate: the runner with more sign-ups behind it is the stronger signal.
  const delta = x - y || a.signups - b.signups
  return direction === 'asc' ? delta : -delta
}

/** Paid filter values shared by the attendee list and the Users page. */
export const PAID_FILTER = { PAID: 'paid', NEVER: 'never' } as const
export type PaidFilter = '' | (typeof PAID_FILTER)[keyof typeof PAID_FILTER]

export function matchesPaidFilter(paid: boolean, filter: PaidFilter): boolean {
  return !filter || (filter === PAID_FILTER.PAID) === paid
}

// ── Run recency ──────────────────────────────────────────────────────────────

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** The IST calendar day a moment falls on, as a day count. */
function istDay(ms: number): number {
  return Math.floor((ms + IST_OFFSET_MS) / DAY_MS)
}

/**
 * Whole IST calendar days since the runner last checked in: 0 = today,
 * 1 = yesterday. Null when they have never run. Calendar days, not 24-hour
 * blocks, so a Sunday-morning run reads as "7 days ago" all of next Sunday.
 */
export function daysSinceRun(lastRunAt: string | null, now: number = Date.now()): number | null {
  if (!lastRunAt) return null
  const ran = Date.parse(lastRunAt)
  if (!Number.isFinite(ran)) return null
  return Math.max(0, istDay(now) - istDay(ran))
}

/**
 * The four bands, most recent first. `maxDays` is the last day still inside
 * the band: 13 days ago is "active", 14 is "cooling", 60 is "cooling", 61 is
 * "lapsed". Someone with no check-in at all is "never".
 */
export const RUN_RECENCY = [
  { key: 'active', emoji: '😁', label: 'Ran in the last 13 days', short: 'Last 13 days', maxDays: 13 },
  { key: 'cooling', emoji: '🙂', label: 'Ran 14 to 60 days ago', short: '14 to 60 days ago', maxDays: 60 },
  { key: 'lapsed', emoji: '☹️', label: 'Last ran 61 or more days ago', short: '61+ days ago', maxDays: Infinity },
  { key: 'never', emoji: '😜', label: 'Has not come for a run yet', short: 'No runs yet', maxDays: null },
] as const

export type RunRecency = (typeof RUN_RECENCY)[number]
export type RunRecencyKey = RunRecency['key']

const NEVER_RAN = RUN_RECENCY[3]

/** The band for a day count from `daysSinceRun` (null = never ran). */
export function runRecency(days: number | null): RunRecency {
  if (days === null) return NEVER_RAN
  return RUN_RECENCY.find(band => band.maxDays !== null && days <= band.maxDays) ?? NEVER_RAN
}
