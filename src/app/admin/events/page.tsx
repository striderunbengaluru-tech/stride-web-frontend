import Link from 'next/link'
import { Plus } from 'lucide-react'
import { AdminPageHeader, StatStrip } from '@/components/admin/admin-ui'
import { adminClient } from '@/lib/supabase/admin'
import { EventsAdminClient, type AdminEventRow } from '@/components/admin/events-admin-client'
import { validatePackageSpots, collectSpotHolds, countRetiredSpots, type SpotHoldRow } from '@/lib/events/package-spots'
import { eventPriceLabel, FREE_LABEL } from '@/lib/utils/money'
import type { EventPackage } from '@/types/event'
import { requireEventsAccess } from '@/lib/auth/admin-access'
import { ownerRoleFilter } from '@/lib/auth/event-access'
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows'
import { loadEventRegistrations } from '@/lib/admin/event-registrations'
import { ADMIN_EVENTS_PAGE_SIZE, filterEventList, pageOf, parseEventListQuery } from '@/lib/admin/event-list'
import { computeUserStats, type StatsEvent, type StatsRegistration } from '@/lib/admin/user-stats'

export const metadata = { title: 'Events — Admin' }

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function AdminEventsPage({ searchParams }: PageProps) {
  // ADMIN sees every event; a lead only lead-created ones. The filter is in the
  // query, and everything below — counts, registrations — is scoped to the
  // events it returns, so nothing about an admin event reaches a lead's page.
  const { role } = await requireEventsAccess()
  const listQuery = parseEventListQuery(await searchParams)
  const ownerRole = ownerRoleFilter(role)

  let eventsQuery = adminClient
    .from('events')
    .select('id, name, subtitle, slug, status, event_date, end_date, location, price_paise, capacity, banner_images, cover_url, created_at, updated_at, created_by, updated_by, invite_only, registrations_closed, packages, packages_enabled, is_slay_event')
    .order('event_date', { ascending: false })
  if (ownerRole) eventsQuery = eventsQuery.eq('owner_role', ownerRole)

  const [{ data: allEvents }, { data: statsEvents }, allRegCounts] = await Promise.all([
    eventsQuery,
    // Every event, not just the visible ones: a runner's show-up rate is over
    // their whole history. Only the resulting per-runner totals leave this
    // function, so a lead still learns nothing about any single admin event.
    adminClient
      .from('events')
      .select('id, status, event_date, end_date, is_test_event'),
    // Paged: these rows are counted per event, and a count is only right over
    // the whole table. An unpaged select stops at db.max_rows (1000) silently.
    fetchAllRows<SpotHoldRow & StatsRegistration>('registration counts', (from, to) =>
      adminClient
        .from('event_registrations')
        .select('event_id, user_id, status, created_at, selected_packages, checked_in_at, amount_paid_paise')
        .order('id', { ascending: true })
        .range(from, to)
    ),
  ])

  const visibleIds = new Set((allEvents ?? []).map(e => e.id as string))
  const regCounts = allRegCounts.filter(r => visibleIds.has(r.event_id))
  const statsByUser = computeUserStats(allRegCounts, (statsEvents ?? []) as StatsEvent[])

  // Confirmed registrations per event, and — for invite-only events — how many
  // applications are still waiting on a decision.
  const confirmedByEvent = new Map<string, number>()
  const appliedByEvent = new Map<string, number>()
  const checkedInByEvent = new Map<string, number>()
  // Registrations per event, for spots held by packages that have been removed.
  const regsByEvent = new Map<string, SpotHoldRow[]>()
  for (const reg of regCounts) {
    const regs = regsByEvent.get(reg.event_id) ?? []
    regs.push(reg)
    regsByEvent.set(reg.event_id, regs)

    if (reg.status === 'CONFIRMED') {
      confirmedByEvent.set(reg.event_id, (confirmedByEvent.get(reg.event_id) ?? 0) + 1)
      if (reg.checked_in_at) {
        checkedInByEvent.set(reg.event_id, (checkedInByEvent.get(reg.event_id) ?? 0) + 1)
      }
    } else if (reg.status === 'APPLIED') {
      appliedByEvent.set(reg.event_id, (appliedByEvent.get(reg.event_id) ?? 0) + 1)
    }
  }

  const rows: AdminEventRow[] = (allEvents ?? []).map(e => {
    let thumbUrl: string | null = e.cover_url ?? null
    try {
      const arr = JSON.parse(e.banner_images ?? '[]') as string[]
      if (arr[0]) thumbUrl = arr[0]
    } catch { /* keep cover_url */ }

    // Events whose package spots don't add up to capacity — the state the
    // spotsTotal backfill leaves legacy events in. They still register fine
    // (unbudgeted packages fall back to total capacity), but the next save is
    // blocked until fixed, so flag them here rather than letting the admin find
    // out mid-edit.
    let packages: EventPackage[] = []
    try {
      const parsed = JSON.parse(e.packages ?? '[]')
      if (Array.isArray(parsed)) packages = parsed as EventPackage[]
    } catch { /* treated as no packages */ }
    const packagesEnabled = e.packages_enabled ?? false
    const retiredSpots = packagesEnabled
      ? countRetiredSpots(collectSpotHolds(regsByEvent.get(e.id) ?? []), packages)
      : 0
    const spotsMismatch = Boolean(
      validatePackageSpots(packages, e.capacity ?? null, packagesEnabled, retiredSpots)
    )
    const priceLabel = eventPriceLabel(e.price_paise ?? 0, packages, e.packages_enabled ?? false)

    return {
      id: e.id,
      name: e.name ?? '',
      subtitle: e.subtitle ?? null,
      slug: e.slug ?? '',
      status: (e.status ?? 'DRAFT') as 'DRAFT' | 'PUBLISHED' | 'CANCELLED',
      eventDate: e.event_date ?? null,
      endDate: e.end_date ?? null,
      location: e.location ?? null,
      pricePaise: e.price_paise ?? 0,
      capacity: e.capacity ?? null,
      confirmedCount: confirmedByEvent.get(e.id) ?? 0,
      checkedInCount: checkedInByEvent.get(e.id) ?? 0,
      appliedCount: appliedByEvent.get(e.id) ?? 0,
      inviteOnly: e.invite_only ?? false,
      slay: e.is_slay_event === true,
      registrationsClosed: e.registrations_closed ?? false,
      // Reuses the `packages` already parsed above. Deriving the label from
      // pricePaise alone showed "Free" for every package event, since packages
      // leave that column at 0.
      priceLabel,
      isFree: priceLabel === FREE_LABEL,
      spotsMismatch,
      thumbUrl,
      createdAt: e.created_at ?? '',
      updatedAt: e.updated_at ?? '',
      // Null on every event that predates the attribution columns — the card
      // renders an em dash rather than inventing an actor.
      createdBy: e.created_by ?? null,
      updatedBy: e.updated_by ?? null,
    }
  })

  // Participants are loaded for the events on the page being viewed only. The
  // ids come from `rows`, which is already scoped to what this viewer may
  // manage, so a lead still cannot reach an admin event by editing the URL.
  const pageEvents = pageOf(filterEventList(rows, listQuery), listQuery.page, ADMIN_EVENTS_PAGE_SIZE)
  const registrations = await loadEventRegistrations(new Set(pageEvents.items.map(e => e.id)), statsByUser)

  const published = rows.filter(r => r.status === 'PUBLISHED').length
  const upcoming = rows.filter(r => r.status === 'PUBLISHED' && r.eventDate && new Date(r.eventDate) >= new Date()).length
  const totalConfirmed = Array.from(confirmedByEvent.values()).reduce((s, n) => s + n, 0)

  return (
    <div>
      <AdminPageHeader
        title='Events'
        summary={`${rows.length} total · ${published} published · ${upcoming} upcoming`}
        action={
          <Link
            href='/admin/events/new'
            className='inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md bg-stride-yellow-accent px-4 text-sm font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90'
          >
            <Plus size={15} aria-hidden='true' />
            New event
          </Link>
        }
      />

      <StatStrip
        className='mb-5'
        stats={[
          { label: 'Total events', value: rows.length },
          { label: 'Published', value: published },
          { label: 'Upcoming', value: upcoming },
          { label: 'Confirmed registrations', value: totalConfirmed.toLocaleString('en-IN') },
        ]}
      />

      <EventsAdminClient events={rows} registrations={registrations} initialQuery={{ ...listQuery, page: pageEvents.page }} />
    </div>
  )
}
