import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getEventBySlug } from '@/lib/data/events'
import { firstPoster, getEventRoute } from '@/lib/data/event-route'
import { RunNavigatorLoader } from '@/components/events/run-navigator-loader'

type Props = { params: Promise<{ slug: string }> }

// Same window as the event page; saving a route in the admin editor purges it.
export const revalidate = 60

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const event = await getEventBySlug(slug)
  return {
    title: event ? `Route: ${event.name}` : 'Run route',
    description: 'Follow the run route live, with turn directions and distance covered.',
    // A tool for the day of the run, not a page to land on from search.
    robots: { index: false },
  }
}

/**
 * Live navigation for one event's route. Public, like the event page: a route
 * is the same information as the route link already shown there, and asking a
 * runner to sign in at the start line would cost more than it protects.
 */
export default async function EventNavigatePage({ params }: Props) {
  const { slug } = await params
  const event = await getEventBySlug(slug)
  // Same visibility rule as the event page: a draft is not public.
  if (!event || event.status === 'DRAFT') notFound()

  const route = await getEventRoute(event.id)
  if (!route) notFound()

  return (
    <RunNavigatorLoader
      eventName={event.name}
      eventHref={`/events/${slug}`}
      path={route.path}
      coins={route.coins}
      laps={route.laps}
      startsAt={event.event_date}
      posterUrl={firstPoster(event.banner_images) ?? event.cover_url ?? null}
    />
  )
}
