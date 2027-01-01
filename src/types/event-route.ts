import { z } from 'zod'
import { haversineMeters, type LngLat } from '@/lib/route/geo'

/** A route editor's limits. A city run has tens of waypoints and a few hundred path points. */
export const MAX_WAYPOINTS = 200
export const MAX_PATH_POINTS = 8000
/** Coins an admin can drop on one route. */
export const MAX_COINS = 150
/** Times round a loop one run can go. */
export const MAX_LAPS = 50
/** A route whose ends are this close is a loop, and can be run in laps. */
const LOOP_GAP_M = 30

const lng = z.number().finite().min(-180).max(180)
const lat = z.number().finite().min(-90).max(90)

const waypointSchema = z.object({
  lng,
  lat,
  /** Whether the stretch leading to this point followed mapped paths or is a straight line. */
  snap: z.boolean(),
  /** Index of this point in `path`, so the editor can reopen the route stretch by stretch. */
  at: z.number().int().min(0),
})

/** Waypoints sit on the path in order, from its first point to its last. */
function waypointsFitPath({ waypoints, path }: { waypoints: { at: number }[]; path: unknown[] }): boolean {
  return (
    waypoints[0].at === 0 &&
    waypoints[waypoints.length - 1].at === path.length - 1 &&
    waypoints.every((w, i) => i === 0 || w.at >= waypoints[i - 1].at)
  )
}

const MISALIGNED = { message: 'Waypoints do not line up with the path.' }

/** More than one lap only makes sense on a route that ends where it starts. */
function lapsFitPath({ laps, path }: { laps: number; path: [number, number][] }): boolean {
  return laps === 1 || haversineMeters(path[0], path[path.length - 1]) <= LOOP_GAP_M
}
const NOT_A_LOOP = { message: 'Only a loop can have more than one lap.' }
const waypoints = z.array(waypointSchema).min(2).max(MAX_WAYPOINTS)
const path = z.array(z.tuple([lng, lat])).min(2).max(MAX_PATH_POINTS)
const coins = z.array(z.tuple([lng, lat])).max(MAX_COINS).default([])
const laps = z.number().int().min(1).max(MAX_LAPS).default(1)

export const eventRouteInputSchema = z.object({
  eventId: z.string().min(1).max(64),
  waypoints,
  path,
  coins,
  laps,
}).refine(waypointsFitPath, MISALIGNED).refine(lapsFitPath, NOT_A_LOOP)

export const ROUTE_NAME_MIN = 2
export const ROUTE_NAME_MAX = 60
export const routeNameSchema = z.string().trim().min(ROUTE_NAME_MIN).max(ROUTE_NAME_MAX)
export const savedRouteIdSchema = z.string().uuid()

export const savedRouteInputSchema = z.object({
  name: routeNameSchema,
  waypoints,
  path,
  coins,
  laps,
}).refine(waypointsFitPath, MISALIGNED).refine(lapsFitPath, NOT_A_LOOP)

export type RouteWaypoint = z.infer<typeof waypointSchema>
export type EventRouteInput = z.infer<typeof eventRouteInputSchema>

export type EventRoute = {
  waypoints: RouteWaypoint[]
  path: LngLat[]
  /** Where the coins sit. Empty for a route without any. */
  coins: LngLat[]
  /** Times round the route the run goes. 1 unless the route is a loop. */
  laps: number
  /** The length of one lap, in metres. */
  distanceM: number
}

export type EventRouteResult = { ok: true; distanceM: number } | { error: string }

/** A library route as the picker lists it: no geometry, so the list stays light. */
export type SavedRouteSummary = { id: string; name: string; distanceM: number; turnCount: number }

export type SavedRouteResult = { ok: true; route: SavedRouteSummary } | { error: string }
export type SavedRouteLoadResult = { ok: true; route: EventRoute } | { error: string }
/** `removedFrom` counts the events that used the route and no longer have one. */
export type SavedRouteDeleteResult = { ok: true; removedFrom: number } | { error: string }
