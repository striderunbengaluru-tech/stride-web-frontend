'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import clsx from 'clsx'
import { ChevronDown, Coins, Copy, CornerUpRight, Loader2, MoreVertical, Pencil, Repeat, Route, Share2, Timer, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { FIELD_LABEL } from '@/components/admin/admin-ui'
import { deleteSavedRouteAction, duplicateSavedRouteAction } from '@/lib/actions/route-library'
import { EASY_PACE_SECONDS_PER_KM, formatDistance } from '@/lib/route/geo'
import { formatDateNumericIST, formatTimeIST } from '@/lib/utils/ist'
import { ROUTE_PREVIEW_SIZE } from '@/lib/route/preview'
import type { SavedRouteSummary } from '@/types/event-route'

/** An event whose route is this saved route. */
export type RouteUse = { eventId: string; name: string; slay: boolean }
/** What a row shows beyond the summary: the route's shape and how many coins are on it. */
export type RouteExtra = {
  points: string
  /** The same for two routes that are the same line. */
  lineKey: string
  coins: number
  laps: number
  createdBy: string | null
  createdAt: string | null
  updatedAt: string | null
}

const MENU_ITEM_BASE = 'flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors disabled:opacity-40'
const MENU_ITEM = `${MENU_ITEM_BASE} text-white/80 hover:bg-white/5 hover:text-white`
// Red, because it cannot be undone.
const MENU_ITEM_DANGER = `${MENU_ITEM_BASE} border-t border-white/10 text-red-400 hover:bg-red-500/15 hover:text-red-300`

/** One figure about the route: a yellow icon, a bold number and its unit. */
function Stat({ icon: Icon, value, unit }: { icon: LucideIcon; value: string; unit: string }) {
  return (
    <span className='inline-flex items-baseline gap-1'>
      <Icon size={13} className='self-center text-stride-yellow-accent' aria-hidden='true' />
      <span className='font-mono text-sm font-bold leading-none tabular-nums text-white'>{value}</span>
      <span className='text-xs text-white/50'>{unit}</span>
    </span>
  )
}

const fmtDateTime = (at: string | null) => (at ? `${formatDateNumericIST(at)}, ${formatTimeIST(at)}` : '—')

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className='min-w-0'>
      <p className={clsx(FIELD_LABEL, 'mb-1')}>{label}</p>
      {children}
    </div>
  )
}

/** Asks before a delete, and says which events lose their navigation with it. */
function DeleteRouteDialog({ route, losing, pending, onCancel, onConfirm }: {
  route: SavedRouteSummary
  /** Events that stop offering navigation when this route goes. */
  losing: RouteUse[]
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  return createPortal(
    <div className='fixed inset-0 z-100 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center' onClick={onCancel}>
      <div role='alertdialog' aria-modal='true' aria-labelledby='delete-route-title' aria-describedby='delete-route-text' className='w-full max-w-md rounded-lg border border-white/15 bg-stride-purple-primary p-5 shadow-2xl' onClick={event => event.stopPropagation()}>
        <h2 id='delete-route-title' className='flex items-center gap-2 font-figtree text-base font-semibold text-white'>
          <TriangleAlert size={18} className='shrink-0 text-red-300' aria-hidden='true' />Delete this route?
        </h2>
        <div id='delete-route-text' className='mt-2 text-sm text-white/65'>
          <p><span className='font-medium text-white'>{route.name}</span> will be deleted for good. This cannot be undone.</p>
          {losing.length > 0 && (
            <>
              <p className='mt-3'>It will also be taken off {losing.length === 1 ? 'this event' : 'these events'}, and Start navigation will disappear from {losing.length === 1 ? 'its page' : 'their pages'}:</p>
              <ul className='mt-1.5 list-disc space-y-0.5 pl-5 text-white'>
                {losing.map(use => <li key={use.eventId} className='line-clamp-1'>{use.name}</li>)}
              </ul>
            </>
          )}
        </div>
        <div className='mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end'>
          <button type='button' onClick={onCancel} disabled={pending} autoFocus className='inline-flex min-h-11 items-center justify-center rounded-md border border-white/15 px-4 text-sm font-medium text-white/80 transition-colors hover:bg-white/6 hover:text-white disabled:opacity-40'>
            Cancel
          </button>
          <button type='button' onClick={onConfirm} disabled={pending} className='inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-red-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-400 disabled:opacity-60'>
            {pending ? <Loader2 size={15} className='animate-spin' aria-hidden='true' /> : <Trash2 size={15} aria-hidden='true' />}
            Delete route
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** The route's shape, north up, with a green dot at the start. */
function RoutePreview({ points }: { points: string }) {
  const start = points.split(' ')[0]?.split(',')
  return (
    <svg
      viewBox={`0 0 ${ROUTE_PREVIEW_SIZE} ${ROUTE_PREVIEW_SIZE}`}
      className='size-14 shrink-0 rounded-md border border-white/10 bg-white/5'
      aria-hidden='true'
    >
      <polyline points={points} fill='none' strokeWidth={4} strokeLinecap='round' strokeLinejoin='round' className='stroke-stride-yellow-accent' />
      {start?.length === 2 && <circle cx={start[0]} cy={start[1]} r={5} strokeWidth={2} className='fill-emerald-400 stroke-stride-purple-primary' />}
    </svg>
  )
}

/** Copies the route's public link, the one that opens it for anyone. */
async function copyRouteLink(id: string) {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}/routes/${id}`)
    toast.success('Link copied')
  } catch {
    toast.error('This browser could not copy the link.')
  }
}

function RouteMenu({ route, pending, onDuplicate, onDelete }: {
  route: SavedRouteSummary
  pending: boolean
  onDuplicate: () => void
  onDelete: () => void
}) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)

  // A tap anywhere else, or Escape, closes the menu.
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={wrapper} className='relative shrink-0'>
      <button
        type='button'
        onClick={() => setOpen(!open)}
        aria-haspopup='menu'
        aria-expanded={open}
        aria-label={`Actions for ${route.name}`}
        className='flex size-11 items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white'
      >
        <MoreVertical size={18} aria-hidden='true' />
      </button>
      {open && (
        <div role='menu' aria-label={`Actions for ${route.name}`} className='absolute right-0 top-full z-30 mt-1 w-44 overflow-hidden rounded-md border border-white/15 bg-stride-purple-primary shadow-2xl'>
          <Link href={`/admin/routes/${route.id}`} role='menuitem' className={MENU_ITEM}>
            <Pencil size={15} className='shrink-0 text-white/50' aria-hidden='true' />Edit
          </Link>
          <button type='button' role='menuitem' onClick={() => { setOpen(false); void copyRouteLink(route.id) }} className={`${MENU_ITEM} border-t border-white/10`}>
            <Share2 size={15} className='shrink-0 text-white/50' aria-hidden='true' />Share
          </button>
          <button type='button' role='menuitem' disabled={pending} onClick={() => { setOpen(false); onDuplicate() }} className={`${MENU_ITEM} border-t border-white/10`}>
            <Copy size={15} className='shrink-0 text-white/50' aria-hidden='true' />Duplicate
          </button>
          <button type='button' role='menuitem' disabled={pending} onClick={() => { setOpen(false); onDelete() }} className={MENU_ITEM_DANGER}>
            <Trash2 size={15} className='shrink-0' aria-hidden='true' />Delete
          </button>
        </div>
      )}
    </div>
  )
}

function RouteRow({ route, extra, uses, hasTwin, onDeleted, onDuplicated }: {
  route: SavedRouteSummary
  extra: RouteExtra | undefined
  uses: RouteUse[]
  /** Another saved route is the same line, so events keep theirs when this one is deleted. */
  hasTwin: boolean
  onDeleted: (id: string, lineKey: string | undefined, removedFrom: number) => void
  onDuplicated: (copy: SavedRouteSummary, from: string) => void
}) {
  const [pending, startTransition] = useTransition()
  const [expanded, setExpanded] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const detailsId = `route-details-${route.id}`
  const laps = extra?.laps ?? 1
  const [distance, distanceUnit] = formatDistance(route.distanceM * laps).split(' ')
  const coins = extra?.coins ?? 0
  const minutes = Math.round(((route.distanceM * laps) / 1000) * EASY_PACE_SECONDS_PER_KM / 60)

  const duplicate = () => {
    startTransition(async () => {
      const result = await duplicateSavedRouteAction(route.id)
      if ('error' in result) {
        toast.error(result.error)
        return
      }
      onDuplicated(result.route, route.id)
      toast.success(`Saved as "${result.route.name}"`)
    })
  }

  const remove = () => {
    startTransition(async () => {
      const result = await deleteSavedRouteAction(route.id)
      setConfirming(false)
      if ('error' in result) {
        toast.error(result.error)
        return
      }
      onDeleted(route.id, extra?.lineKey, result.removedFrom)
      toast.success(result.removedFrom > 0
        ? `Route deleted and taken off ${result.removedFrom} ${result.removedFrom === 1 ? 'event' : 'events'}`
        : 'Route deleted')
    })
  }

  return (
    <li>
      <div className='flex items-center gap-3 p-3 sm:px-4'>
        {extra?.points && <RoutePreview points={extra.points} />}
        <div className='min-w-0 flex-1'>
          <p className='line-clamp-1 font-figtree text-base font-semibold text-white'>{route.name}</p>
          <p className='mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5'>
            <Stat icon={Route} value={distance} unit={distanceUnit} />
            <Stat icon={Timer} value={String(minutes)} unit='min' />
            <Stat icon={CornerUpRight} value={String(route.turnCount)} unit={route.turnCount === 1 ? 'turn' : 'turns'} />
            <Stat icon={Coins} value={String(coins)} unit={coins === 1 ? 'coin' : 'coins'} />
            {laps > 1 && <Stat icon={Repeat} value={String(laps)} unit='laps' />}
          </p>
        </div>
        <button
          type='button'
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={`${expanded ? 'Hide' : 'Show'} details for ${route.name}`}
          className='flex size-11 shrink-0 items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white'
        >
          <ChevronDown size={18} className={clsx('transition-transform', expanded && 'rotate-180')} aria-hidden='true' />
        </button>
        <RouteMenu route={route} pending={pending} onDuplicate={duplicate} onDelete={() => setConfirming(true)} />
      </div>

      {confirming && (
        <DeleteRouteDialog route={route} losing={hasTwin ? [] : uses} pending={pending} onCancel={() => setConfirming(false)} onConfirm={remove} />
      )}

      {expanded && (
        <div id={detailsId} className='grid grid-cols-2 gap-x-6 gap-y-4 border-t border-white/10 bg-white/2 px-4 py-4 text-xs sm:grid-cols-3'>
          <Detail label='Created by'>
            <p className='line-clamp-1 text-white/75'>{extra?.createdBy ?? '—'}</p>
            <p className='mt-0.5 font-mono tabular-nums text-white/40'>{fmtDateTime(extra?.createdAt ?? null)}</p>
          </Detail>
          <Detail label='Last updated'>
            <p className='font-mono tabular-nums text-white/75'>{fmtDateTime(extra?.updatedAt ?? null)}</p>
          </Detail>
          <div className='col-span-2 min-w-0 sm:col-span-1'>
            <p className={clsx(FIELD_LABEL, 'mb-1')}>Used in</p>
            <div className='flex flex-wrap items-center gap-1.5'>
              {uses.length === 0 ? (
                <span className='text-white/40'>No events yet</span>
              ) : uses.map(use => (
                <Link
                  key={use.eventId}
                  href={`/admin/events/${use.eventId}/route`}
                  className='inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-md border border-white/12 bg-white/5 px-2 text-xs text-white/85 transition-colors hover:border-white/30 hover:text-white'
                >
                  <span className='line-clamp-1'>{use.name}</span>
                  {use.slay && <span className='shrink-0 rounded bg-slay-pink px-1 py-px text-[10px] font-bold uppercase tracking-wide text-white'>Slay</span>}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </li>
  )
}

export function RoutesAdminClient({ initialRoutes, initialExtras, usedIn }: {
  initialRoutes: SavedRouteSummary[]
  initialExtras: Record<string, RouteExtra>
  usedIn: Record<string, RouteUse[]>
}) {
  const [routes, setRoutes] = useState(initialRoutes)
  const [extras, setExtras] = useState(initialExtras)
  const [uses, setUses] = useState(usedIn)

  if (routes.length === 0) {
    return (
      <p className='rounded-lg border border-white/10 bg-white/3 p-6 text-sm text-white/60'>
        No routes yet. Press New route, draw it on the map and give it a name.
      </p>
    )
  }

  const removeRoute = (id: string, lineKey: string | undefined, removedFrom: number) => {
    setRoutes(list => list.filter(item => item.id !== id))
    // Its events lost their route, so they no longer show under any route.
    if (removedFrom > 0) setUses(all => Object.fromEntries(Object.entries(all).filter(([routeId]) => extras[routeId]?.lineKey !== lineKey)))
  }

  // A fresh copy is the same line as its original, so it shares its shape, coins and events.
  const addCopy = (copy: SavedRouteSummary, from: string) => {
    setRoutes(list => [...list, copy].sort((a, b) => a.name.localeCompare(b.name)))
    setExtras(all => (all[from] ? { ...all, [copy.id]: all[from] } : all))
    setUses(all => (all[from] ? { ...all, [copy.id]: all[from] } : all))
  }

  return (
    <ul className='divide-y divide-white/10 rounded-lg border border-white/10 bg-white/3'>
      {routes.map(route => (
        <RouteRow
          key={route.id}
          route={route}
          extra={extras[route.id]}
          uses={uses[route.id] ?? []}
          hasTwin={routes.some(other => other.id !== route.id && !!extras[route.id] && extras[other.id]?.lineKey === extras[route.id].lineKey)}
          onDeleted={removeRoute}
          onDuplicated={addCopy}
        />
      ))}
    </ul>
  )
}
