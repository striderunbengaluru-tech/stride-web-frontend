import { z } from 'zod'
import { adminClient } from '@/lib/supabase/admin'
import { ROUTE_TABLE_MISSING, coinsColumnMissing, routeColumnFallbacks } from '@/lib/data/event-route'
import type { EventRoute, SavedRouteSummary } from '@/types/event-route'

/** More than a club will ever keep; a bound so the list can never grow unchecked. */
const MAX_LISTED = 200

const summarySchema = z.object({
  id: z.string(),
  name: z.string(),
  distance_m: z.number(),
  turn_count: z.number(),
})

const geometrySchema = z.object({
  waypoints: z.array(z.object({ lng: z.number(), lat: z.number(), snap: z.boolean(), at: z.number().int().min(0) })),
  path: z.array(z.tuple([z.number(), z.number()])).min(2),
  distance_m: z.number(),
  coins: z.array(z.tuple([z.number(), z.number()])).optional(),
  laps: z.number().int().min(1).optional(),
})

export type SavedRouteList = { routes: SavedRouteSummary[]; tableMissing: boolean }

/**
 * The route library, by name. Reads with the service role: callers must have
 * passed requireEventsAccess() or requireEventManager() first.
 */
export async function listSavedRoutes(): Promise<SavedRouteList> {
  const { data, error } = await adminClient
    .from('saved_routes')
    .select('id, name, distance_m, turn_count')
    .order('name')
    .limit(MAX_LISTED)

  if (error) {
    if (error.code === ROUTE_TABLE_MISSING) return { routes: [], tableMissing: true }
    console.error('[route-library] list failed:', error.message)
    return { routes: [], tableMissing: false }
  }

  const parsed = z.array(summarySchema).safeParse(data)
  if (!parsed.success) return { routes: [], tableMissing: false }
  return {
    routes: parsed.data.map(r => ({ id: r.id, name: r.name, distanceM: r.distance_m, turnCount: r.turn_count })),
    tableMissing: false,
  }
}

export type NamedSavedRoute = { name: string; turnCount: number; route: EventRoute }

/**
 * One saved route with its name, or null when it is gone. Also read, without a
 * sign-in, by the shared route page: it returns the name and the line only,
 * never who made the route, so keep it that way.
 */
export async function readNamedSavedRoute(id: string): Promise<NamedSavedRoute | null> {
  const query = (columns: string) => adminClient.from('saved_routes').select(columns).eq('id', id).maybeSingle()
  let { data, error } = await query('name, turn_count, waypoints, path, distance_m, coins, laps')
  for (const columns of routeColumnFallbacks('name, turn_count, waypoints, path, distance_m').slice(1)) {
    if (!coinsColumnMissing(error)) break
    ({ data, error } = await query(columns))
  }
  if (error) {
    console.error('[route-library] read failed:', error.message)
    return null
  }
  const parsed = geometrySchema.extend({ name: z.string(), turn_count: z.number() }).safeParse(data)
  if (!parsed.success) return null
  return {
    name: parsed.data.name,
    turnCount: parsed.data.turn_count,
    route: { waypoints: parsed.data.waypoints, path: parsed.data.path, coins: parsed.data.coins ?? [], laps: parsed.data.laps ?? 1, distanceM: parsed.data.distance_m },
  }
}

/** One saved route's full line, or null when it is gone. Same access rule as the list. */
export async function readSavedRoute(id: string): Promise<EventRoute | null> {
  return (await readNamedSavedRoute(id))?.route ?? null
}
