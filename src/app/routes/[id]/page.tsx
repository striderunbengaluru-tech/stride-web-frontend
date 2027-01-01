import { cache } from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { readNamedSavedRoute } from '@/lib/data/route-library'
import { RunNavigatorLoader } from '@/components/events/run-navigator-loader'
import { savedRouteIdSchema } from '@/types/event-route'

type Props = { params: Promise<{ id: string }> }

// An edit in the admin route editor shows here within a minute.
export const revalidate = 60

/** One read per request, shared by the metadata and the page. Anything that is not a route id reads as "not found". */
const getSharedRoute = cache(async (id: string) => {
  const parsed = savedRouteIdSchema.safeParse(id)
  return parsed.success ? readNamedSavedRoute(parsed.data) : null
})

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The line under the route's name in a link preview, e.g. "5.2 km · 2 laps · 14 turns · 3 coins." */
function describe(saved: NonNullable<Awaited<ReturnType<typeof getSharedRoute>>>): string {
  const { route, turnCount } = saved
  const facts = [
    `${((route.distanceM * route.laps) / 1000).toFixed(1)} km`,
    ...(route.laps > 1 ? [plural(route.laps, 'lap')] : []),
    plural(turnCount * route.laps, 'turn'),
    ...(route.coins.length > 0 ? [plural(route.coins.length, 'coin')] : []),
  ]
  return `${facts.join(' · ')}. Follow this Stride route live, with turn directions and distance covered.`
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const saved = await getSharedRoute(id)
  if (!saved) return { title: 'Run route', robots: { index: false } }
  const description = describe(saved)
  return {
    title: saved.name,
    description,
    openGraph: { type: 'website', title: saved.name, description, url: `/routes/${id}` },
    twitter: { card: 'summary_large_image', title: saved.name, description },
    // Reached by a shared link, not a page to land on from search.
    robots: { index: false },
  }
}

/**
 * A saved route, opened from a link an admin shared. Public to whoever has the
 * link: the id is a random uuid that is listed nowhere, and the page shows only
 * the route's name and line, never who made it or which events use it.
 */
export default async function SharedRoutePage({ params }: Props) {
  const { id } = await params
  const saved = await getSharedRoute(id)
  if (!saved) notFound()

  return (
    <RunNavigatorLoader
      eventName={saved.name}
      eventHref='/'
      backLabel='Back to the home page'
      runKey={`/routes/${id}`}
      path={saved.route.path}
      coins={saved.route.coins}
      laps={saved.route.laps}
    />
  )
}
