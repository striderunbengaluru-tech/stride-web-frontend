import { adminClient } from '@/lib/supabase/admin'
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows'
import { formatDayMonthIST, formatDateNumericIST, istDayKey } from '@/lib/utils/ist'

// One club's dashboard numbers. Stride and Slay each get their own page, and
// both are this module run with a different club: an event belongs to Slay when
// `events.is_slay_event` is true and to Stride otherwise, and everything below
// is counted over that club's events only. Test events never count.
//
// The two rates are measured per half-month: the 1st to the 15th, and the 16th
// to the end of the month, in IST. The headline is the latest period that has
// finished, so a rate is never read off a fortnight that is still filling up.

export type Club = 'stride' | 'slay'

const GENDER_KEYS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const
const AGE_BUCKETS = ['18-24', '25-34', '35-44', '45+'] as const
type AgeBucket = (typeof AGE_BUCKETS)[number]

/** How many finished half-months the trend chart shows. */
const TREND_PERIODS = 6
const WEEKS_OF_REGISTRATIONS = 8
const FIRST_HALF_LAST_DAY = 15
const DAY_MS = 86_400_000

// ── Half-month periods ───────────────────────────────────────────────────────

/** A half-month, addressed by a number that goes up by one each period. */
type Period = { index: number; start: string; end: string }

/** `YYYY-MM-DD` (an IST civil date) → the running index of its half-month. */
function periodIndex(dayKey: string): number {
  const [year, month, day] = dayKey.split('-').map(Number)
  return (year * 12 + (month - 1)) * 2 + (day > FIRST_HALF_LAST_DAY ? 1 : 0)
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function periodFromIndex(index: number): Period {
  const monthIndex = Math.floor(index / 2)
  const year = Math.floor(monthIndex / 12)
  const month = (monthIndex % 12) + 1
  const secondHalf = index % 2 === 1
  // Day 0 of the next month is the last day of this one.
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return {
    index,
    start: `${year}-${pad(month)}-${secondHalf ? FIRST_HALF_LAST_DAY + 1 : '01'}`,
    end: `${year}-${pad(month)}-${secondHalf ? lastDay : FIRST_HALF_LAST_DAY}`,
  }
}

/** "16 Dec to 31 Dec 2026". The keys are IST civil dates, so noon IST is safe to format. */
function periodLabel(period: Period, withYear: boolean): string {
  const at = (key: string) => `${key}T12:00:00+05:30`
  return `${formatDayMonthIST(at(period.start))} to ${withYear ? formatDateNumericIST(at(period.end)) : formatDayMonthIST(at(period.end))}`
}

// ── Rates ────────────────────────────────────────────────────────────────────

function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null
}

/** Change in percentage points, or null when either side has no rate. */
function pointChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null
  return Math.round((current - previous) * 10) / 10
}

type PeriodTally = { signups: number; checkIns: number; runners: Set<string> }

function emptyTally(): PeriodTally {
  return { signups: 0, checkIns: 0, runners: new Set() }
}

function participationOf(tally: PeriodTally | undefined): number | null {
  return tally ? percent(tally.checkIns, tally.signups) : null
}

/** Of the runners who checked in during `previous`, the share who did again in `current`. */
function returnRateOf(previous: PeriodTally | undefined, current: PeriodTally | undefined): { rate: number | null; returned: number; cohort: number } {
  const cohort = previous?.runners.size ?? 0
  if (!previous || cohort === 0) return { rate: null, returned: 0, cohort }
  let returned = 0
  if (current) for (const id of previous.runners) if (current.runners.has(id)) returned += 1
  return { rate: percent(returned, cohort), returned, cohort }
}

// ── Shapes ───────────────────────────────────────────────────────────────────

export type RateCard = {
  /** Percentage with one decimal, or null when the period had nothing to measure. */
  value: number | null
  /** Percentage points against the period before. */
  change: number | null
  /** The counts behind the rate, as a sentence. */
  detail: string
}

export type ClubDashboardData = {
  club: Club
  events: number
  runners: number
  /** "16 Dec to 31 Dec 2026" — the period the two rates are for. */
  periodLabel: string
  /** "1 Dec to 15 Dec" — what the change is measured against. */
  previousPeriodLabel: string
  participation: RateCard
  returnRate: RateCard
  trend: { period: string; participation: number | null; returnRate: number | null }[]
  weeklyRegistrations: { week: string; registrations: number }[]
  genderDistribution: { label: string; key: (typeof GENDER_KEYS)[number]; value: number }[]
  ageDistribution: { bucket: AgeBucket; count: number }[]
}

type EventRow = {
  id: string
  event_date: string | null
  status: string | null
  is_test_event: boolean | null
  is_slay_event: boolean | null
}

type RegistrationRow = {
  id: string
  user_id: string
  event_id: string
  created_at: string
  checked_in_at: string | null
  users: { gender: string | null; date_of_birth: string | null } | null
}

function ageBucket(dob: string, now: number): AgeBucket | null {
  const ms = now - Date.parse(dob)
  if (!Number.isFinite(ms) || ms <= 0) return null
  const years = Math.floor(ms / (365.25 * DAY_MS))
  if (years < 18) return null
  if (years < 25) return '18-24'
  if (years < 35) return '25-34'
  if (years < 45) return '35-44'
  return '45+'
}

/** Monday of the IST week a moment falls in, as an IST day count. */
function istWeekStart(ms: number): number {
  const day = Math.floor((ms + 5.5 * 3_600_000) / DAY_MS)
  // Day 0 of the epoch was a Thursday, so day 4 was the first Monday.
  return day - (((day - 4) % 7) + 7) % 7
}

const GENDER_LABELS: Record<(typeof GENDER_KEYS)[number], string> = {
  MALE: 'Male', FEMALE: 'Female', OTHER: 'Other', PREFER_NOT_TO_SAY: 'Prefer not to say',
}

/**
 * Everything one club's dashboard shows. The caller MUST have run
 * requireFullAdmin() first: this reads with the service-role client.
 */
export async function loadClubDashboard(club: Club, now: number = Date.now()): Promise<ClubDashboardData> {
  const [{ data: eventRows, error: eventsError }, registrations] = await Promise.all([
    adminClient
      .from('events')
      .select('id, event_date, status, is_test_event, is_slay_event')
      .overrideTypes<EventRow[], { merge: false }>(),
    // Paged: a rate is only right over every row, and an unpaged select stops
    // at db.max_rows (1000) without saying so.
    fetchAllRows<RegistrationRow>('club registrations', (from, to) =>
      adminClient
        .from('event_registrations')
        .select('id, user_id, event_id, created_at, checked_in_at, users(gender, date_of_birth)')
        .eq('status', 'CONFIRMED')
        .order('id', { ascending: true })
        .range(from, to)
        .overrideTypes<RegistrationRow[], { merge: false }>()
    ),
  ])
  if (eventsError) throw new Error('Could not load events.')

  const wantSlay = club === 'slay'
  const clubEvents = new Map<string, EventRow>()
  for (const event of eventRows ?? []) {
    if (event.is_test_event === true) continue
    if ((event.is_slay_event === true) === wantSlay) clubEvents.set(event.id, event)
  }

  const currentIndex = periodIndex(istDayKey(now))
  const latest = periodFromIndex(currentIndex - 1)
  const previous = periodFromIndex(currentIndex - 2)

  const tallies = new Map<number, PeriodTally>()
  const runners = new Map<string, { date_of_birth: string | null }>()
  const genderCounts: Record<(typeof GENDER_KEYS)[number], number> = { MALE: 0, FEMALE: 0, OTHER: 0, PREFER_NOT_TO_SAY: 0 }

  const thisWeek = istWeekStart(now)
  const weekly = new Array<number>(WEEKS_OF_REGISTRATIONS).fill(0)

  for (const reg of registrations) {
    const event = clubEvents.get(reg.event_id)
    if (!event) continue

    runners.set(reg.user_id, { date_of_birth: reg.users?.date_of_birth ?? null })

    const weeksAgo = (thisWeek - istWeekStart(Date.parse(reg.created_at))) / 7
    if (weeksAgo >= 0 && weeksAgo < WEEKS_OF_REGISTRATIONS) weekly[WEEKS_OF_REGISTRATIONS - 1 - weeksAgo] += 1

    const checkedIn = Boolean(reg.checked_in_at)
    if (checkedIn) {
      const gender = reg.users?.gender
      if (gender && (GENDER_KEYS as readonly string[]).includes(gender)) {
        genderCounts[gender as (typeof GENDER_KEYS)[number]] += 1
      }
    }

    // A sign-up belongs to the half-month its run was held in. A cancelled run
    // is not a seat anyone could have used, so it is not a missed sign-up.
    if (!event.event_date || event.status === 'CANCELLED') continue
    const index = periodIndex(istDayKey(event.event_date))
    if (index >= currentIndex) continue
    const tally = tallies.get(index) ?? emptyTally()
    tally.signups += 1
    if (checkedIn) {
      tally.checkIns += 1
      tally.runners.add(reg.user_id)
    }
    tallies.set(index, tally)
  }

  const participationNow = participationOf(tallies.get(latest.index))
  const participationBefore = participationOf(tallies.get(previous.index))
  const returnNow = returnRateOf(tallies.get(previous.index), tallies.get(latest.index))
  const returnBefore = returnRateOf(tallies.get(previous.index - 1), tallies.get(previous.index))
  const latestTally = tallies.get(latest.index) ?? emptyTally()

  const trend = Array.from({ length: TREND_PERIODS }, (_, i) => {
    const period = periodFromIndex(latest.index - (TREND_PERIODS - 1 - i))
    return {
      period: periodLabel(period, false),
      participation: participationOf(tallies.get(period.index)),
      returnRate: returnRateOf(tallies.get(period.index - 1), tallies.get(period.index)).rate,
    }
  })

  const ageCounts: Record<AgeBucket, number> = { '18-24': 0, '25-34': 0, '35-44': 0, '45+': 0 }
  for (const runner of runners.values()) {
    const bucket = runner.date_of_birth ? ageBucket(runner.date_of_birth, now) : null
    if (bucket) ageCounts[bucket] += 1
  }

  const weekStartMs = (weeksAgo: number) => (thisWeek - weeksAgo * 7) * DAY_MS + DAY_MS / 2

  return {
    club,
    events: clubEvents.size,
    runners: runners.size,
    periodLabel: periodLabel(latest, true),
    previousPeriodLabel: periodLabel(previous, false),
    participation: {
      value: participationNow,
      change: pointChange(participationNow, participationBefore),
      detail: latestTally.signups > 0
        ? `${latestTally.checkIns.toLocaleString('en-IN')} check-ins from ${latestTally.signups.toLocaleString('en-IN')} sign-ups`
        : 'No runs with sign-ups in this period',
    },
    returnRate: {
      value: returnNow.rate,
      change: pointChange(returnNow.rate, returnBefore.rate),
      detail: returnNow.cohort > 0
        ? `${returnNow.returned.toLocaleString('en-IN')} of ${returnNow.cohort.toLocaleString('en-IN')} runners from ${periodLabel(previous, false)} ran again`
        : `Nobody checked in during ${periodLabel(previous, false)}`,
    },
    trend,
    weeklyRegistrations: weekly.map((registrations, i) => ({
      week: formatDayMonthIST(new Date(weekStartMs(WEEKS_OF_REGISTRATIONS - 1 - i))),
      registrations,
    })),
    genderDistribution: GENDER_KEYS.map(key => ({ label: GENDER_LABELS[key], key, value: genderCounts[key] })),
    ageDistribution: AGE_BUCKETS.map(bucket => ({ bucket, count: ageCounts[bucket] })),
  }
}
