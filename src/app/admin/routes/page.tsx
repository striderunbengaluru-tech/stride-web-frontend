import { createHash } from 'node:crypto'
import Link from 'next/link'
import { z } from 'zod'
import { Plus } from 'lucide-react'
import { AdminPageHeader } from '@/components/admin/admin-ui'
import { RoutesAdminClient, type RouteExtra, type RouteUse } from '@/components/admin/routes-admin-client'
import { adminClient } from '@/lib/supabase/admin'
import { requireFullAdmin } from '@/lib/auth/admin-access'
import { listSavedRoutes } from '@/lib/data/route-library'
import { routePreviewPoints } from '@/lib/route/preview'

export const metadata = { title: 'Routes — Admin' }

/** The same bound the saved routes list reads under. */
const MAX_SAVED_ROUTES = 200

type RoutesPageData = { extras: Record<string, RouteExtra>; usedIn: Record<string, RouteUse[]> }

const pointSchema = z.tuple([z.number(), z.number()])
const savedRowSchema = z.object({
  id: z.string(),
  distance_m: z.number(),
  waypoints: z.unknown(),
  path: z.array(pointSchema),
  coins: z.array(pointSchema).nullish(),
  laps: z.number().nullish(),
  created_by: z.string().nullish(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
})

/** Two routes are the same route when their points and length match. */
const fingerprint = (row: { distance_m: unknown; waypoints: unknown }) => `${String(row.distance_m)}:${JSON.stringify(row.waypoints)}`

/**
 * Each saved route's shape and coin count, and the events it is in use on.
 *
 * An event keeps its own copy of a route, so "in use" is worked out by
 * comparing the copies: an event whose route was redrawn afterwards no longer
 * counts, which is the truthful answer.
 */
async function loadPageData(): Promise<RoutesPageData> {
  const [{ data: eventRoutes }, { data: savedRows }] = await Promise.all([
    adminClient.from('event_routes').select('event_id, distance_m, waypoints'),
    adminClient.from('saved_routes').select('id, distance_m, waypoints, path, coins, laps, created_by, created_at, updated_at').limit(MAX_SAVED_ROUTES),
  ])
  const saved = z.array(savedRowSchema).safeParse(savedRows ?? [])
  const rows = saved.success ? saved.data : []

  const routedIds = (eventRoutes ?? []).map(row => row.event_id as string)
  const { data: events } = routedIds.length > 0
    ? await adminClient.from('events').select('id, name, is_slay_event').in('id', routedIds)
    : { data: [] }
  const known = new Map((events ?? []).map(event => [event.id as string, event]))

  // A duplicate that has not been changed yet is the same line as its original, so both count as in use.
  const savedByFingerprint = new Map<string, string[]>()
  const extras: Record<string, RouteExtra> = {}
  for (const row of rows) {
    const key = fingerprint(row)
    savedByFingerprint.set(key, [...(savedByFingerprint.get(key) ?? []), row.id])
    // Only the drawn shape goes to the browser, not the full line.
    extras[row.id] = {
      points: routePreviewPoints(row.path),
      // Lets the browser tell which routes are the same line without holding the lines.
      lineKey: createHash('sha256').update(key).digest('hex').slice(0, 16),
      coins: row.coins?.length ?? 0,
      laps: row.laps ?? 1,
      createdBy: row.created_by ?? null,
      createdAt: row.created_at ?? null,
      updatedAt: row.updated_at ?? null,
    }
  }
  const usedIn: Record<string, RouteUse[]> = {}
  for (const row of eventRoutes ?? []) {
    const event = known.get(row.event_id as string)
    if (!event) continue
    for (const routeId of savedByFingerprint.get(fingerprint(row)) ?? []) {
      (usedIn[routeId] ??= []).push({ eventId: event.id as string, name: event.name as string, slay: event.is_slay_event === true })
    }
  }
  return { extras, usedIn }
}

export default async function RoutesPage() {
  // Admin only. A stride lead reaches saved routes from inside an event's route editor.
  await requireFullAdmin()
  const [library, { extras, usedIn }] = await Promise.all([listSavedRoutes(), loadPageData()])

  return (
    <div>
      <AdminPageHeader
        title='Routes'
        summary='Routes you draw once and reuse. To put one on an event, open the event and choose it under Run route.'
        action={(
          <Link
            href='/admin/routes/new'
            className='inline-flex min-h-11 items-center gap-1.5 rounded-md bg-stride-yellow-accent px-4 text-sm font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90 md:min-h-9'
          >
            <Plus size={15} aria-hidden='true' />New route
          </Link>
        )}
      />
      {library.tableMissing ? (
        <p className='rounded-lg border border-amber-300/30 bg-amber-300/10 p-4 text-sm text-amber-100'>
          Saved routes aren&apos;t set up yet. Run{' '}
          <code className='font-mono text-stride-yellow-accent'>supabase-migrations/2027-01-05-route-library.sql</code>{' '}
          in the Supabase SQL Editor, then reload this page.
        </p>
      ) : (
        <RoutesAdminClient initialRoutes={library.routes} initialExtras={extras} usedIn={usedIn} />
      )}
    </div>
  )
}
