'use server'

import { adminClient } from '@/lib/supabase/admin'
import { requireEventManager } from '@/lib/actions/require-admin'
import { canManageEventId } from '@/lib/auth/event-access'
import { notSetUpMessage, ROUTE_TABLE_MISSING, writeRouteExtras } from '@/lib/data/event-route'
import { purgeEventRoute } from '@/lib/data/event-route-purge'
import { roundLngLat } from '@/lib/route/geo'
import { measureRoute } from '@/lib/route/measure'
import { eventRouteInputSchema, type EventRouteResult } from '@/types/event-route'

// Same message whether the event is missing or not the caller's to manage, so a
// stride lead learns nothing about admin events from it.
const EVENT_NOT_MANAGEABLE = 'That event doesn’t exist or isn’t one you can manage.'
const TABLE_MISSING = 'Routes aren’t set up yet. Run supabase-migrations/2027-01-04-event-routes.sql, then save again.'

export async function saveEventRouteAction(input: unknown): Promise<EventRouteResult> {
  const { actorName, role } = await requireEventManager()

  const parsed = eventRouteInputSchema.safeParse(input)
  if (!parsed.success) return { error: 'That route couldn’t be read. Reload the page and draw it again.' }
  const { eventId } = parsed.data

  if (!(await canManageEventId(role, eventId))) return { error: EVENT_NOT_MANAGEABLE }

  const measured = measureRoute(parsed.data.waypoints, parsed.data.path)
  if ('error' in measured) return measured
  const { waypoints, path, distanceM } = measured

  const coins = parsed.data.coins.map(roundLngLat)
  const { error } = await writeRouteExtras(coins, parsed.data.laps, extra => adminClient.from('event_routes').upsert({
    event_id: eventId,
    waypoints,
    path,
    distance_m: distanceM,
    updated_by: actorName,
    updated_at: new Date().toISOString(),
    ...extra,
  }))

  if (error) {
    const notSetUp = notSetUpMessage(error.code)
    if (notSetUp) return { error: notSetUp }
    if (error.code === ROUTE_TABLE_MISSING) return { error: TABLE_MISSING }
    console.error('[event-route] save failed:', error.message)
    return { error: 'The route couldn’t be saved. Try again.' }
  }

  await purgeEventRoute(eventId)
  return { ok: true, distanceM }
}

export async function deleteEventRouteAction(eventId: unknown): Promise<EventRouteResult> {
  const { role } = await requireEventManager()

  if (typeof eventId !== 'string' || !eventId) return { error: EVENT_NOT_MANAGEABLE }
  if (!(await canManageEventId(role, eventId))) return { error: EVENT_NOT_MANAGEABLE }

  const { error } = await adminClient.from('event_routes').delete().eq('event_id', eventId)
  if (error) {
    if (error.code === ROUTE_TABLE_MISSING) return { error: TABLE_MISSING }
    console.error('[event-route] delete failed:', error.message)
    return { error: 'The route couldn’t be removed. Try again.' }
  }

  await purgeEventRoute(eventId)
  return { ok: true, distanceM: 0 }
}
