import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { z } from 'zod'
import { adminClient } from '@/lib/supabase/admin'
import type { LngLat } from '@/lib/route/geo'
import type { EventRoute } from '@/types/event-route'

export const eventRouteTag = (eventId: string) => `event-route:${eventId}`

const ROUTE_REVALIDATE = 300

/** PostgREST's "relation does not exist": the event_routes migration has not been run. */
export const ROUTE_TABLE_MISSING = 'PGRST205'

/** A query named the `coins` column before the route-coins migration added it. */
const COINS_COLUMN_MISSING = new Set(['42703', 'PGRST204'])
export const coinsColumnMissing = (error: { code?: string } | null) => !!error?.code && COINS_COLUMN_MISSING.has(error.code)
export const COINS_NOT_SET_UP = 'Coins need one more database step: run supabase-migrations/2027-01-06-route-coins.sql, then save again.'
export const LAPS_NOT_SET_UP = 'Laps need one more database step: run supabase-migrations/2027-01-07-route-laps.sql, then save again.'
/** The message for a write refused because a column it needs is not there yet, if that is why it failed. */
export const notSetUpMessage = (code: string | undefined): string | null =>
  code === 'COINS_NOT_SET_UP' ? COINS_NOT_SET_UP : code === 'LAPS_NOT_SET_UP' ? LAPS_NOT_SET_UP : null

type WriteError = { code?: string; message: string } | null

type RouteExtras = { coins?: LngLat[]; laps?: number }

/**
 * Runs a route write that stores coins and laps. Each lives in a column added
 * by a later migration. Where a column is absent, a route that does not need
 * it (no coins, one lap) is written without it, and a route that does is
 * refused with a message naming the file to run.
 */
export async function writeRouteExtras<T extends { error: WriteError }>(
  coins: LngLat[],
  laps: number,
  write: (extra: RouteExtras) => PromiseLike<T>,
): Promise<T | { error: { code: 'COINS_NOT_SET_UP' | 'LAPS_NOT_SET_UP'; message: string }; data: null }> {
  let result = await write({ coins, laps })
  if (!coinsColumnMissing(result.error)) return result
  if (laps > 1) return { error: { code: 'LAPS_NOT_SET_UP', message: LAPS_NOT_SET_UP }, data: null }
  result = await write({ coins })
  if (!coinsColumnMissing(result.error)) return result
  if (coins.length > 0) return { error: { code: 'COINS_NOT_SET_UP', message: COINS_NOT_SET_UP }, data: null }
  return write({})
}

/** Column lists for reading a route, newest schema first; each later one drops a column an unrun migration adds. */
export const routeColumnFallbacks = (base: string) => [`${base}, coins, laps`, `${base}, coins`, base]

// What is stored is re-checked on the way out: a row edited by hand in the SQL
// editor must not be able to crash the navigation screen.
const storedRouteSchema = z.object({
  waypoints: z.array(z.object({ lng: z.number(), lat: z.number(), snap: z.boolean(), at: z.number().int().min(0) })),
  path: z.array(z.tuple([z.number(), z.number()])).min(2),
  distance_m: z.number(),
  coins: z.array(z.tuple([z.number(), z.number()])).optional(),
  laps: z.number().int().min(1).optional(),
})

export type RouteRead = { route: EventRoute | null; tableMissing: boolean }

/** Uncached read, for the route editor. */
export async function readEventRoute(eventId: string): Promise<RouteRead> {
  const query = (columns: string) => adminClient.from('event_routes').select(columns).eq('event_id', eventId).maybeSingle()
  let { data, error } = await query('waypoints, path, distance_m, coins, laps')
  for (const columns of routeColumnFallbacks('waypoints, path, distance_m').slice(1)) {
    if (!coinsColumnMissing(error)) break
    ({ data, error } = await query(columns))
  }

  if (error) {
    if (error.code === ROUTE_TABLE_MISSING) return { route: null, tableMissing: true }
    console.error('[event-route] read failed:', error.message)
    return { route: null, tableMissing: false }
  }

  const parsed = storedRouteSchema.safeParse(data)
  if (!parsed.success) return { route: null, tableMissing: false }
  return {
    route: { waypoints: parsed.data.waypoints, path: parsed.data.path, coins: parsed.data.coins ?? [], laps: parsed.data.laps ?? 1, distanceM: parsed.data.distance_m },
    tableMissing: false,
  }
}

/**
 * An event's route for the public pages, or null when it has none. Cached and
 * tagged; saving or removing a route in the editor purges the tag.
 *
 * This reads with the service role and does no visibility check of its own:
 * callers must only pass the id of an event they are already showing.
 */
export const getEventRoute = cache((eventId: string): Promise<EventRoute | null> =>
  unstable_cache(
    async () => (await readEventRoute(eventId)).route,
    ['event-route', eventId],
    { tags: [eventRouteTag(eventId)], revalidate: ROUTE_REVALIDATE },
  )()
)

/** The first of the event's poster images, which are stored as a JSON list. */
export function firstPoster(bannerImages: string | null): string | null {
  if (!bannerImages) return null
  try {
    const first: unknown = (JSON.parse(bannerImages) as unknown[])[0]
    return typeof first === 'string' ? first : null
  } catch {
    return null
  }
}
