import Link from 'next/link'
import { Plus } from 'lucide-react'
import { AdminPageHeader, StatStrip } from '@/components/admin/admin-ui'
import { adminClient } from '@/lib/supabase/admin'
import { RacesAdminClient, type AdminRaceRow } from '@/components/admin/races-admin-client'
import { requireFullAdmin } from '@/lib/auth/admin-access'
import { istDayKey } from '@/lib/utils/ist'
import type { RaceStatus } from '@/types/race'

export const metadata = { title: 'Race calendar — Admin' }

type RaceAdminRowDb = {
  id: string
  name: string
  slug: string
  status: RaceStatus
  race_date: string
  has_start_time: boolean
  registration_deadline: string | null
  city: string
  venue: string | null
  organizer: string | null
  distances: string[] | null
  registration_url: string | null
  coupon_code: string | null
  discount_percent: number | null
  poster_images: string[] | null
  created_at: string
  updated_at: string
  created_by: string | null
  updated_by: string | null
}

async function fetchAdminRaces(): Promise<{ rows: AdminRaceRow[]; todayKey: string }> {
  const { data } = await adminClient
    .from('races')
    .select('id, name, slug, status, race_date, has_start_time, registration_deadline, city, venue, organizer, distances, registration_url, coupon_code, discount_percent, poster_images, created_at, updated_at, created_by, updated_by')
    .order('race_date', { ascending: false })

  const rows: AdminRaceRow[] = ((data ?? []) as unknown as RaceAdminRowDb[]).map(r => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    status: r.status,
    raceDate: r.race_date,
    hasStartTime: r.has_start_time,
    registrationDeadline: r.registration_deadline,
    city: r.city,
    venue: r.venue,
    organizer: r.organizer,
    distances: r.distances ?? [],
    registrationUrl: r.registration_url,
    couponCode: r.coupon_code,
    discountPercent: r.discount_percent,
    thumbUrl: r.poster_images?.[0] ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    createdBy: r.created_by,
    updatedBy: r.updated_by,
  }))

  return { rows, todayKey: istDayKey(Date.now()) }
}

export default async function AdminRaceCalendarPage() {
  // ADMIN only. A lead reaching this route is redirected to check-in.
  await requireFullAdmin()

  const { rows, todayKey } = await fetchAdminRaces()
  const published = rows.filter(r => r.status === 'PUBLISHED').length
  const upcoming = rows.filter(r => r.status === 'PUBLISHED' && istDayKey(r.raceDate) >= todayKey).length
  const withCoupon = rows.filter(r => r.couponCode).length

  return (
    <div>
      <AdminPageHeader
        title='Race calendar'
        summary='Third-party races Stride points runners to.'
        action={
          <Link
            href='/admin/race-calendar/new'
            className='inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md bg-stride-yellow-accent px-4 text-sm font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90'
          >
            <Plus size={15} aria-hidden='true' />
            New race
          </Link>
        }
      />

      <StatStrip
        className='mb-5'
        stats={[
          { label: 'Total races', value: rows.length },
          { label: 'Published', value: published },
          { label: 'Upcoming', value: upcoming },
          { label: 'With coupon', value: withCoupon },
        ]}
      />

      <RacesAdminClient races={rows} todayKey={todayKey} />
    </div>
  )
}
