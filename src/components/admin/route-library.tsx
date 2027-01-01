'use client'

import { useState, useTransition } from 'react'
import { BookmarkPlus, Check, Library, Loader2, Pencil, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  deleteSavedRouteAction, loadSavedRouteAction, renameSavedRouteAction, saveRouteToLibraryAction,
} from '@/lib/actions/route-library'
import { EASY_PACE_SECONDS_PER_KM, formatDistance, type LngLat } from '@/lib/route/geo'
import {
  ROUTE_NAME_MAX, ROUTE_NAME_MIN, type EventRoute, type RouteWaypoint, type SavedRouteSummary,
} from '@/types/event-route'

type Props = {
  initialRoutes: SavedRouteSummary[]
  /** The saved_routes migration has not been run yet. */
  tableMissing: boolean
  /** Admins can rename and delete; leads can save and use. */
  canManage: boolean
  /** The route on the map right now, or null when it has fewer than two points. */
  current: { waypoints: RouteWaypoint[]; path: LngLat[]; coins: LngLat[]; laps: number } | null
  /** The editor is mid-edit or mid-save. */
  busy: boolean
  /** Put a saved route on the map. */
  onUse: (route: EventRoute, name: string) => void
}

const INPUT = 'min-h-11 w-full min-w-0 rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white placeholder:text-white/35 focus:border-stride-yellow-accent focus:outline-none md:min-h-9'
const ICON_BUTTON = 'inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-white/15 text-white/70 transition-colors hover:bg-white/6 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 md:size-9'
const byName = (a: SavedRouteSummary, b: SavedRouteSummary) => a.name.localeCompare(b.name)
const easyMinutes = (distanceM: number) => Math.round((distanceM / 1000) * EASY_PACE_SECONDS_PER_KM / 60)

export function RouteLibrary({ initialRoutes, tableMissing, canManage, current, busy, onUse }: Props) {
  const [routes, setRoutes] = useState(initialRoutes)
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const locked = busy || pending

  const saveCurrent = () => {
    if (!current) return
    startTransition(async () => {
      const result = await saveRouteToLibraryAction({ name: newName, ...current })
      if ('error' in result) {
        toast.error(result.error)
        return
      }
      setRoutes(list => [...list, result.route].sort(byName))
      setNewName('')
      toast.success(`Saved "${result.route.name}" to your routes`)
    })
  }

  const use = (route: SavedRouteSummary) => startTransition(async () => {
    const result = await loadSavedRouteAction(route.id)
    if ('error' in result) {
      toast.error(result.error)
      return
    }
    onUse(result.route, route.name)
  })

  const rename = () => {
    if (!renaming) return
    startTransition(async () => {
      const result = await renameSavedRouteAction(renaming.id, renaming.name)
      if ('error' in result) {
        toast.error(result.error)
        return
      }
      setRoutes(list => list.map(r => (r.id === result.route.id ? result.route : r)).sort(byName))
      setRenaming(null)
      toast.success('Route renamed')
    })
  }

  const remove = (route: SavedRouteSummary) => {
    if (!window.confirm(`Delete "${route.name}" from saved routes? Events already using it keep their route.`)) return
    startTransition(async () => {
      const result = await deleteSavedRouteAction(route.id)
      if ('error' in result) {
        toast.error(result.error)
        return
      }
      setRoutes(list => list.filter(r => r.id !== route.id))
      toast.success('Saved route deleted')
    })
  }

  const nameReady = newName.trim().length >= ROUTE_NAME_MIN

  return (
    <section className='mt-8 rounded-lg border border-white/10 bg-white/3'>
      <div className='flex items-center gap-3 border-b border-white/10 px-4 py-3'>
        <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-stride-yellow-accent/15 text-stride-yellow-accent'>
          <Library size={18} aria-hidden='true' />
        </span>
        <div className='min-w-0 flex-1'>
          <h2 className='font-figtree text-sm font-semibold text-white'>Saved routes</h2>
          <p className='text-xs text-white/50'>Routes you reuse. Picking one copies it onto this event.</p>
        </div>
        <p className='font-mono text-2xl font-bold leading-none tabular-nums text-white'>{routes.length}</p>
      </div>

      {tableMissing ? (
        <p className='p-4 text-sm text-amber-100'>
          Saved routes aren&apos;t set up yet. Run{' '}
          <code className='font-mono text-stride-yellow-accent'>supabase-migrations/2027-01-05-route-library.sql</code>{' '}
          in the Supabase SQL Editor, then reload this page.
        </p>
      ) : (
        <>
          <form
            className='flex flex-col gap-2 border-b border-white/10 p-4 sm:flex-row'
            onSubmit={event => { event.preventDefault(); saveCurrent() }}
          >
            <label htmlFor='route-library-name' className='sr-only'>Name for the route on the map</label>
            <input
              id='route-library-name'
              className={INPUT}
              value={newName}
              onChange={event => setNewName(event.target.value)}
              maxLength={ROUTE_NAME_MAX}
              placeholder={current ? 'Name this route, e.g. Cubbon Park 5K loop' : 'Draw a route on the map first'}
              disabled={!current || locked}
            />
            <button
              type='submit'
              disabled={!current || !nameReady || locked}
              className='inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md border border-stride-yellow-accent/60 px-4 text-sm font-semibold text-stride-yellow-accent transition-colors hover:bg-stride-yellow-accent/10 disabled:cursor-not-allowed disabled:opacity-40 md:min-h-9'
            >
              {pending ? <Loader2 size={15} className='animate-spin' aria-hidden='true' /> : <BookmarkPlus size={15} aria-hidden='true' />}
              Save to my routes
            </button>
          </form>

          {routes.length === 0 ? (
            <p className='p-4 text-sm text-white/50'>No saved routes yet. Draw one above, name it, and it will be here for the next event.</p>
          ) : (
            <ul className='divide-y divide-white/10'>
              {routes.map(route => (
                <li key={route.id} className='flex flex-col gap-3 p-4 sm:flex-row sm:items-center'>
                  {renaming?.id === route.id ? (
                    <form className='flex min-w-0 flex-1 items-center gap-2' onSubmit={event => { event.preventDefault(); rename() }}>
                      <label htmlFor={`rename-${route.id}`} className='sr-only'>New name for {route.name}</label>
                      <input
                        id={`rename-${route.id}`}
                        className={INPUT}
                        value={renaming.name}
                        onChange={event => setRenaming({ id: route.id, name: event.target.value })}
                        maxLength={ROUTE_NAME_MAX}
                        autoFocus
                      />
                      <button type='submit' className={ICON_BUTTON} disabled={locked || renaming.name.trim().length < ROUTE_NAME_MIN} aria-label='Save the new name'>
                        <Check size={16} aria-hidden='true' />
                      </button>
                      <button type='button' className={ICON_BUTTON} onClick={() => setRenaming(null)} aria-label='Cancel renaming'>
                        <X size={16} aria-hidden='true' />
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className='min-w-0 flex-1'>
                        <p className='line-clamp-1 font-figtree text-sm font-semibold text-white'>{route.name}</p>
                        <p className='mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-white/55'>
                          <span><span className='text-base font-bold text-white'>{formatDistance(route.distanceM)}</span></span>
                          <span><span className='text-base font-bold text-white'>{easyMinutes(route.distanceM)}</span> min</span>
                          <span><span className='text-base font-bold text-white'>{route.turnCount}</span> turns</span>
                        </p>
                      </div>
                      <div className='flex items-center gap-2'>
                        <button
                          type='button'
                          onClick={() => use(route)}
                          disabled={locked}
                          className='inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-stride-yellow-accent px-4 text-sm font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none md:min-h-9'
                        >
                          Use this route
                        </button>
                        {canManage && (
                          <>
                            <button type='button' className={ICON_BUTTON} onClick={() => setRenaming({ id: route.id, name: route.name })} disabled={locked} aria-label={`Rename ${route.name}`}>
                              <Pencil size={15} aria-hidden='true' />
                            </button>
                            <button type='button' className={`${ICON_BUTTON} hover:border-red-300/60 hover:text-red-300`} onClick={() => remove(route)} disabled={locked} aria-label={`Delete ${route.name}`}>
                              <Trash2 size={15} aria-hidden='true' />
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
