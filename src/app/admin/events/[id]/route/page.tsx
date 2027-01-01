import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { adminClient } from '@/lib/supabase/admin'
import { AdminPageHeader } from '@/components/admin/admin-ui'
import { RouteBuilderLoader } from '@/components/admin/route-builder-loader'
import { requireEventsAccess } from '@/lib/auth/admin-access'
import { canManageEvent } from '@/lib/auth/event-access'
import { firstPoster, readEventRoute } from '@/lib/data/event-route'
import { listSavedRoutes } from '@/lib/data/route-library'
import { ROLES } from '@/types/auth'

type Props = { params: Promise<{ id: string }> }

export const metadata = { title: 'Event route — Admin' }

export default async function EventRoutePage({ params }: Props) {
  // ADMIN, or a STRIDE_LEAD on a stride-lead-created event. Checked before the
  // route is read, so a lead who types an admin event's URL gets a 404.
  const { role } = await requireEventsAccess()
  const { id } = await params

  const { data: event } = await adminClient
    .from('events')
    .select('name, slug, owner_role, event_date, banner_images, cover_url')
    .eq('id', id)
    .maybeSingle()
  if (!event || !canManageEvent(role, event.owner_role as string | null)) notFound()

  const [{ route, tableMissing }, library] = await Promise.all([readEventRoute(id), listSavedRoutes()])

  const back = (
    <Link
      href={`/admin/events/${id}/edit`}
      className='inline-flex min-h-11 items-center gap-1.5 rounded-md border border-white/15 px-3.5 text-sm text-white/80 transition-colors hover:bg-white/6 hover:text-white md:min-h-9'
    >
      <ArrowLeft size={15} aria-hidden='true' />Back to event
    </Link>
  )

  return (
    <div>
      <AdminPageHeader
        title='Run route'
        summary={`${event.name as string}. Runners open this route on the event page and follow it live.`}
        action={back}
      />
      {tableMissing && (
        <p className='mb-4 rounded-lg border border-amber-300/30 bg-amber-300/10 p-4 text-sm text-amber-100'>
          Routes can be drawn but not saved yet. Run{' '}
          <code className='font-mono text-stride-yellow-accent'>supabase-migrations/2027-01-04-event-routes.sql</code>{' '}
          in the Supabase SQL Editor, then reload this page.
        </p>
      )}
      <RouteBuilderLoader
        target={{ kind: 'event', eventId: id, eventName: event.name as string, startsAt: (event.event_date as string | null) ?? null, posterUrl: firstPoster(event.banner_images as string | null) ?? (event.cover_url as string | null) ?? null }}
        initialRoute={route}
        savedRoutes={library.routes}
        savedRoutesMissing={library.tableMissing}
        canManageSavedRoutes={role === ROLES.ADMIN}
      />
    </div>
  )
}
