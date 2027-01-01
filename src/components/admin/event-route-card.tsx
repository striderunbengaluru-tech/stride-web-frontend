import Link from 'next/link'
import { ArrowRight, Route } from 'lucide-react'
import { formatDistance } from '@/lib/route/geo'

type Props = {
  /** Null on the create page: a route belongs to an event, so the event has to exist first. */
  eventId: string | null
  /** Length of the saved route in metres, or null when there is none. */
  distanceM: number | null
}

/** The way into the route editor from an event's own page. */
export function EventRouteCard({ eventId, distanceM }: Props) {
  const hasRoute = distanceM !== null
  return (
    <section className='mb-6 flex flex-col gap-4 rounded-lg border border-white/10 bg-white/3 p-4 sm:flex-row sm:items-center'>
      <span className='flex size-11 shrink-0 items-center justify-center rounded-lg bg-stride-yellow-accent/15 text-stride-yellow-accent'>
        <Route size={20} aria-hidden='true' />
      </span>
      <div className='min-w-0 flex-1'>
        <h2 className='font-figtree text-sm font-semibold text-white'>
          Run route
          {hasRoute && (
            <span className='ml-2 font-mono text-sm font-bold tabular-nums text-stride-yellow-accent'>{formatDistance(distanceM)}</span>
          )}
        </h2>
        <p className='mt-0.5 text-sm text-white/55'>
          {eventId === null
            ? 'Create the event first. Then open it again to draw its route on a map.'
            : hasRoute
              ? 'Runners see "Start navigation" on the event page. Save any changes here before you open the map.'
              : 'Draw the route on a map. Once saved, runners see "Start navigation" on the event page. Save any changes here first.'}
        </p>
      </div>
      {eventId !== null && (
        <Link
          href={`/admin/events/${eventId}/route`}
          className='inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md bg-stride-yellow-accent px-4 text-sm font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90 md:min-h-9'
        >
          {hasRoute ? 'Edit route' : 'Create route'}
          <ArrowRight size={15} aria-hidden='true' />
        </Link>
      )}
    </section>
  )
}
