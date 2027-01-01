'use server'

import { adminClient } from '@/lib/supabase/admin'
import { requireEventManager } from '@/lib/actions/require-admin'
import { notSetUpMessage, ROUTE_TABLE_MISSING, writeRouteExtras } from '@/lib/data/event-route'
import { purgeEventRoute } from '@/lib/data/event-route-purge'
import { roundLngLat } from '@/lib/route/geo'
import { readNamedSavedRoute, readSavedRoute } from '@/lib/data/route-library'
import { measureRoute } from '@/lib/route/measure'
import { ROLES } from '@/types/auth'
import {
  ROUTE_NAME_MAX, routeNameSchema, savedRouteIdSchema, savedRouteInputSchema,
  type SavedRouteDeleteResult, type SavedRouteLoadResult, type SavedRouteResult,
} from '@/types/event-route'

// The library holds geography only, no event data, so both event roles may
// read it and add to it. Renaming and deleting change what every other staff
// member sees, so those are an admin's call.

const TABLE_MISSING = 'Saved routes aren’t set up yet. Run supabase-migrations/2027-01-05-route-library.sql, then try again.'
const NAME_INVALID = 'Give the route a name between 2 and 60 characters.'
const NAME_TAKEN = 'A saved route already has that name. Pick another.'
const GONE = 'That saved route no longer exists. Reload the page.'
const ADMIN_ONLY = 'Only an admin can change or delete saved routes.'
/** Postgres unique violation: the case-insensitive name index. */
const UNIQUE_VIOLATION = '23505'
/** How many "Copy of" names are tried before giving up: the first, then (2), (3) and so on. */
const COPY_NAME_TRIES = 9

/** "Copy of X", numbered from the second copy on, cut so it still fits a route name. */
function copyName(name: string, attempt: number): string {
  const suffix = attempt === 1 ? '' : ` (${attempt})`
  return `${`Copy of ${name}`.slice(0, ROUTE_NAME_MAX - suffix.length).trimEnd()}${suffix}`
}

function failure(context: string, error: { code?: string; message: string } | null): { error: string } {
  if (!error) return { error: 'That didn’t go through. Try again.' }
  const notSetUp = notSetUpMessage(error.code)
  if (notSetUp) return { error: notSetUp }
  if (error.code === ROUTE_TABLE_MISSING) return { error: TABLE_MISSING }
  if (error.code === UNIQUE_VIOLATION) return { error: NAME_TAKEN }
  console.error(`[route-library] ${context} failed:`, error.message)
  return { error: 'That didn’t go through. Try again.' }
}

export async function saveRouteToLibraryAction(input: unknown): Promise<SavedRouteResult> {
  const { actorName } = await requireEventManager()

  const parsed = savedRouteInputSchema.safeParse(input)
  if (!parsed.success) {
    const nameIssue = parsed.error.issues.some(issue => issue.path[0] === 'name')
    return { error: nameIssue ? NAME_INVALID : 'That route couldn’t be read. Reload the page and draw it again.' }
  }

  const measured = measureRoute(parsed.data.waypoints, parsed.data.path)
  if ('error' in measured) return measured

  const { data, error } = await writeRouteExtras(parsed.data.coins.map(roundLngLat), parsed.data.laps, extra => adminClient
    .from('saved_routes')
    .insert({
      name: parsed.data.name,
      waypoints: measured.waypoints,
      path: measured.path,
      distance_m: measured.distanceM,
      turn_count: measured.turnCount,
      created_by: actorName,
      ...extra,
    })
    .select('id')
    .single())
  if (error || !data) return failure('save', error)

  return {
    ok: true,
    route: { id: data.id as string, name: parsed.data.name, distanceM: measured.distanceM, turnCount: measured.turnCount },
  }
}

/** A saved route's line, for the editor to load. Attaching it to an event is a separate, checked save. */
export async function loadSavedRouteAction(id: unknown): Promise<SavedRouteLoadResult> {
  await requireEventManager()

  const parsed = savedRouteIdSchema.safeParse(id)
  if (!parsed.success) return { error: GONE }

  const route = await readSavedRoute(parsed.data)
  return route ? { ok: true, route } : { error: GONE }
}

export async function renameSavedRouteAction(id: unknown, name: unknown): Promise<SavedRouteResult> {
  const { role } = await requireEventManager()
  if (role !== ROLES.ADMIN) return { error: ADMIN_ONLY }

  const parsedId = savedRouteIdSchema.safeParse(id)
  if (!parsedId.success) return { error: GONE }
  const parsedName = routeNameSchema.safeParse(name)
  if (!parsedName.success) return { error: NAME_INVALID }

  const { data, error } = await adminClient
    .from('saved_routes')
    .update({ name: parsedName.data, updated_at: new Date().toISOString() })
    .eq('id', parsedId.data)
    .select('id, name, distance_m, turn_count')
    .maybeSingle()
  if (error) return failure('rename', error)
  if (!data) return { error: GONE }

  return {
    ok: true,
    route: {
      id: data.id as string,
      name: data.name as string,
      distanceM: data.distance_m as number,
      turnCount: data.turn_count as number,
    },
  }
}

/** Redraws and renames a saved route. Events that already copied it are not touched. */
export async function updateSavedRouteAction(id: unknown, input: unknown): Promise<SavedRouteResult> {
  const { role } = await requireEventManager()
  if (role !== ROLES.ADMIN) return { error: ADMIN_ONLY }

  const parsedId = savedRouteIdSchema.safeParse(id)
  if (!parsedId.success) return { error: GONE }
  const parsed = savedRouteInputSchema.safeParse(input)
  if (!parsed.success) {
    const nameIssue = parsed.error.issues.some(issue => issue.path[0] === 'name')
    return { error: nameIssue ? NAME_INVALID : 'That route couldn’t be read. Reload the page and draw it again.' }
  }

  const measured = measureRoute(parsed.data.waypoints, parsed.data.path)
  if ('error' in measured) return measured

  const { data, error } = await writeRouteExtras(parsed.data.coins.map(roundLngLat), parsed.data.laps, extra => adminClient
    .from('saved_routes')
    .update({
      name: parsed.data.name,
      waypoints: measured.waypoints,
      path: measured.path,
      distance_m: measured.distanceM,
      turn_count: measured.turnCount,
      updated_at: new Date().toISOString(),
      ...extra,
    })
    .eq('id', parsedId.data)
    .select('id')
    .maybeSingle())
  if (error) return failure('update', error)
  if (!data) return { error: GONE }

  return {
    ok: true,
    route: { id: parsedId.data, name: parsed.data.name, distanceM: measured.distanceM, turnCount: measured.turnCount },
  }
}

/** Saves a second copy of a saved route, named "Copy of" the original, to be changed without touching it. */
export async function duplicateSavedRouteAction(id: unknown): Promise<SavedRouteResult> {
  const { role, actorName } = await requireEventManager()
  if (role !== ROLES.ADMIN) return { error: ADMIN_ONLY }

  const parsed = savedRouteIdSchema.safeParse(id)
  if (!parsed.success) return { error: GONE }
  const original = await readNamedSavedRoute(parsed.data)
  if (!original) return { error: GONE }

  const { route } = original
  const measured = measureRoute(route.waypoints, route.path)
  if ('error' in measured) return measured

  for (let attempt = 1; attempt <= COPY_NAME_TRIES; attempt++) {
    const name = copyName(original.name, attempt)
    const { data, error } = await writeRouteExtras(route.coins, route.laps, extra => adminClient
      .from('saved_routes')
      .insert({
        name,
        waypoints: measured.waypoints,
        path: measured.path,
        distance_m: measured.distanceM,
        turn_count: measured.turnCount,
        created_by: actorName,
        ...extra,
      })
      .select('id')
      .single())
    // That name is taken by an earlier copy: try the next number.
    if (error?.code === UNIQUE_VIOLATION) continue
    if (error || !data) return failure('duplicate', error)
    return { ok: true, route: { id: data.id as string, name, distanceM: measured.distanceM, turnCount: measured.turnCount } }
  }
  return { error: 'This route already has several copies. Rename or delete one, then try again.' }
}

/** Two routes are the same route when their length and points match. */
const sameLine = (a: { waypoints: unknown }, b: { waypoints: unknown }) => JSON.stringify(a.waypoints) === JSON.stringify(b.waypoints)

/**
 * Deletes a saved route and takes it off every event using it, so those events
 * stop offering navigation. An event keeps its own copy of a route, so "using
 * it" means its copy is the same line. While another saved route with that
 * same line remains (an unchanged duplicate), events keep theirs.
 */
export async function deleteSavedRouteAction(id: unknown): Promise<SavedRouteDeleteResult> {
  const { role } = await requireEventManager()
  if (role !== ROLES.ADMIN) return { error: ADMIN_ONLY }

  const parsed = savedRouteIdSchema.safeParse(id)
  if (!parsed.success) return { error: GONE }

  const { data: route, error: readError } = await adminClient
    .from('saved_routes').select('distance_m, waypoints').eq('id', parsed.data).maybeSingle()
  if (readError) return failure('delete', readError)
  if (!route) return { error: GONE }

  const { error } = await adminClient.from('saved_routes').delete().eq('id', parsed.data)
  if (error) return failure('delete', error)

  const [{ data: twins }, { data: eventRoutes, error: usesError }] = await Promise.all([
    adminClient.from('saved_routes').select('waypoints').eq('distance_m', route.distance_m),
    adminClient.from('event_routes').select('event_id, waypoints').eq('distance_m', route.distance_m),
  ])
  if (usesError) return failure('delete (events)', usesError)
  if ((twins ?? []).some(twin => sameLine(twin, route))) return { ok: true, removedFrom: 0 }

  const eventIds = (eventRoutes ?? []).filter(row => sameLine(row, route)).map(row => row.event_id as string)
  if (eventIds.length === 0) return { ok: true, removedFrom: 0 }

  const { error: removeError } = await adminClient.from('event_routes').delete().in('event_id', eventIds)
  if (removeError) {
    console.error('[route-library] removing the deleted route from events failed:', removeError.message)
    return { error: 'The route is deleted, but it could not be taken off its events. Open each event and remove its route.' }
  }
  await Promise.all(eventIds.map(purgeEventRoute))
  return { ok: true, removedFrom: eventIds.length }
}
