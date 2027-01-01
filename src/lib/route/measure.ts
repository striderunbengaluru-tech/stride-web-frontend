import {
  buildTurns, cumulativeDistances, pathLengthMeters, roundLngLat, type LngLat,
} from '@/lib/route/geo'
import type { RouteWaypoint } from '@/types/event-route'

/** Shortest and longest route that can be saved, as a guard against a stray click or a runaway line. */
const MIN_ROUTE_M = 100
const MAX_ROUTE_M = 100_000

export type MeasuredRoute = { waypoints: RouteWaypoint[]; path: LngLat[]; distanceM: number; turnCount: number }

/**
 * A route as it is stored: coordinates rounded, and its length and turns
 * worked out here on the server, never taken from the browser.
 */
export function measureRoute(waypoints: RouteWaypoint[], rawPath: LngLat[]): MeasuredRoute | { error: string } {
  const path = rawPath.map(roundLngLat)
  const distanceM = Math.round(pathLengthMeters(path))
  if (distanceM < MIN_ROUTE_M) return { error: 'That route is under 100 m. Add more points before saving.' }
  if (distanceM > MAX_ROUTE_M) return { error: 'That route is over 100 km. Check for a stray point far from the run.' }
  return {
    waypoints: waypoints.map(w => {
      const [lng, lat] = roundLngLat([w.lng, w.lat])
      return { ...w, lng, lat }
    }),
    path,
    distanceM,
    turnCount: buildTurns(path, cumulativeDistances(path)).length,
  }
}
