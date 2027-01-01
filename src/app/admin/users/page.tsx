import { adminClient } from '@/lib/supabase/admin'
import { UsersClient, type UserRow } from '@/components/admin/users-client'
import { requireFullAdmin } from '@/lib/auth/admin-access'
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows'
import { AdminPageHeader, StatStrip } from '@/components/admin/admin-ui'
import { NO_STATS, computeUserStats, daysSinceRun, showUpPercent, type StatsEvent } from '@/lib/admin/user-stats'

export const metadata = { title: 'Users — Admin' }

// Shapes of the two selects below. Declared here rather than inferred so the
// paged reads stay type-checked against the column lists.
type UserRecord = Omit<UserRow, 'confirmed_count' | 'last_active_at' | 'runs' | 'signups' | 'check_ins' | 'paid_user' | 'paid_events' | 'confirmed_events' | 'last_run_at' | 'days_since_run'>

type RegistrationRecord = {
  user_id: string
  event_id: string
  status: string
  checked_in_at: string | null
  created_at: string | null
  amount_paid_paise: number | null
  events: (StatsEvent & { name: string }) | null
}

/** A runner counts as consistent from this show-up rate up — the top filter band. */
const CONSISTENT_PERCENT = 80

export default async function AdminUsersPage(){
  // ADMIN only. A lead reaching this route is redirected to check-in.
  await requireFullAdmin()

  // Both tables are read in full: the role counts and per-user aggregates below
  // are only correct over every row, and an unpaged select stops at 1000.
  const [users, registrations] = await Promise.all([
    fetchAllRows<UserRecord>('users', (from, to) =>
      adminClient
        .from('users')
        .select('id, full_name, email, username, role, created_at, avatar_url, runner_tag, runs_completed, gender, date_of_birth, contact_number, emergency_contact_number, location, bio, is_blacklisted')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    ),
    // All registrations the user has — for confirmed count + run history
    fetchAllRows<RegistrationRecord>('registrations', async (from, to) => {
      const { data, error } = await adminClient
        .from('event_registrations')
        .select('user_id, event_id, status, checked_in_at, created_at, amount_paid_paise, events(id, name, status, event_date, end_date, is_test_event)')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
      // supabase-js types every embed as an array. `events` is a to-one relation,
      // so at runtime it is a single object (or null) — narrowed here.
      return { data: data as unknown as RegistrationRecord[] | null, error }
    }),
  ])

  // Group history + counts by user_id
  type RunEntry = { eventName: string; eventDate: string | null; checkedInAt: string }
  const runsByUser = new Map<string, RunEntry[]>()
  const confirmedByUser = new Map<string, number>()
  const mostRecentByUser = new Map<string, string | null>()

  for (const reg of registrations) {
    // Confirmed count
    if (reg.status === 'CONFIRMED') {
      confirmedByUser.set(reg.user_id, (confirmedByUser.get(reg.user_id) ?? 0) + 1)
    }
    // Most-recent registration timestamp (any status) for "last seen"
    const prev = mostRecentByUser.get(reg.user_id)
    if (!prev || (reg.created_at && reg.created_at > prev)) {
      mostRecentByUser.set(reg.user_id, reg.created_at ?? null)
    }
    // Run history: check-ins only
    if (reg.checked_in_at) {
      const eventData = reg.events
      if (eventData) {
        const entry: RunEntry = {
          eventName: eventData.name,
          eventDate: eventData.event_date,
          checkedInAt: reg.checked_in_at,
        }
        const existing = runsByUser.get(reg.user_id) ?? []
        existing.push(entry)
        runsByUser.set(reg.user_id, existing)
      }
    }
  }

  // Show-up rate and paid mark, from the registrations already in hand. The
  // event facts ride along on each row's embed, so no second events read.
  const eventsById = new Map<string, StatsEvent>()
  for (const reg of registrations) if (reg.events) eventsById.set(reg.events.id, reg.events)
  const statsByUser = computeUserStats(registrations, [...eventsById.values()])

  const userRows: UserRow[] = users.map(u => {
    const stats = statsByUser.get(u.id) ?? NO_STATS
    return {
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      username: u.username,
      role: u.role,
      created_at: u.created_at,
      avatar_url: u.avatar_url,
      runner_tag: u.runner_tag,
      runs_completed: u.runs_completed,
      gender: u.gender,
      date_of_birth: u.date_of_birth,
      contact_number: u.contact_number,
      emergency_contact_number: u.emergency_contact_number,
      location: u.location,
      bio: u.bio,
      is_blacklisted: u.is_blacklisted === true,
      confirmed_count: confirmedByUser.get(u.id) ?? 0,
      last_active_at: mostRecentByUser.get(u.id) ?? u.created_at,
      runs: runsByUser.get(u.id) ?? [],
      signups: stats.signups,
      check_ins: stats.checkIns,
      paid_user: stats.paid,
      paid_events: stats.paidEvents,
      confirmed_events: stats.confirmedEvents,
      last_run_at: stats.lastRunAt,
      days_since_run: daysSinceRun(stats.lastRunAt),
    }
  })

  const rated = userRows
    .map(u => showUpPercent({ signups: u.signups, checkIns: u.check_ins }))
    .filter((percent): percent is number => percent !== null)
  const count = (n: number) => n.toLocaleString('en-IN')

  return (
    <div>
      <AdminPageHeader title='Users' summary={`${count(userRows.length)} members`} />
      <StatStrip
        className='mb-5'
        stats={[
          { label: 'Total users', value: count(userRows.length) },
          { label: 'Paid users', value: count(userRows.filter(u => u.paid_user).length), hint: 'Have paid for at least one event.' },
          { label: 'With a show-up rate', value: count(rated.length), hint: 'Runners with at least 2 finished sign-ups. Everyone else reads NA.' },
          { label: `Show up ${CONSISTENT_PERCENT}%+`, value: count(rated.filter(p => p >= CONSISTENT_PERCENT).length), hint: `Rated runners who checked in to at least ${CONSISTENT_PERCENT}% of their finished sign-ups.` },
        ]}
      />
      <UsersClient users={userRows} />
    </div>
  )
}
