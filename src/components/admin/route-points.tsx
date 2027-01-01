'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Flag, ListOrdered, Trash2 } from 'lucide-react'
import clsx from 'clsx'

export type ListedPoint = { lng: number; lat: number; snap: boolean }

type Props = {
  points: ListedPoint[]
  /** The last point sits on the first: the run ends where it starts. */
  isLoop: boolean
  busy: boolean
  /** Swap a point with its neighbour: -1 is earlier in the run, 1 is later. */
  onMove: (index: number, by: -1 | 1) => void
  onRemove: (index: number) => void
}

/** Shared with the map's own finish marker, so the list and the map match. */
export const CHEQUERED = 'bg-[repeating-conic-gradient(black_0_25%,white_0_50%)] bg-size-[50%_50%]'
const ICON_BUTTON = 'inline-flex size-11 shrink-0 items-center justify-center rounded-md text-white/60 transition-colors hover:bg-white/8 hover:text-white disabled:cursor-not-allowed disabled:opacity-30 md:size-9'
/** Five decimals is about one metre, which is as fine as a tap on the map gets. */
const COORDINATE_DECIMALS = 5

function PointBadge({ kind, number }: { kind: 'start' | 'finish' | 'via'; number: number }) {
  if (kind === 'start') {
    return (
      <span className='flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white'>
        <Flag size={15} aria-hidden='true' />
      </span>
    )
  }
  if (kind === 'finish') {
    return <span className={clsx('size-8 shrink-0 rounded-md border-2 border-white', CHEQUERED)} aria-hidden='true' />
  }
  return (
    <span className='flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono text-xs font-bold tabular-nums text-white'>
      {number}
    </span>
  )
}

/** Every point of the route in running order, with its coordinates. */
export function RoutePoints({ points, isLoop, busy, onMove, onRemove }: Props) {
  const [open, setOpen] = useState(true)
  const lastIndex = points.length - 1

  return (
    <section className='mt-4 overflow-hidden rounded-lg border border-white/10 bg-white/3'>
      <button
        type='button'
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        aria-controls='route-points-list'
        className='flex w-full flex-col items-center px-4 pb-3 pt-2 text-left transition-colors hover:bg-white/5'
      >
        <span className='mb-2 h-1 w-10 rounded-full bg-white/25' aria-hidden='true' />
        <span className='flex w-full items-center gap-3'>
          <ListOrdered size={18} className='shrink-0 text-stride-yellow-accent' aria-hidden='true' />
          <span className='min-w-0 flex-1'>
            <span className='block font-figtree text-sm font-semibold text-white'>Points on this route</span>
            <span className='block text-xs text-white/50'>In running order, with GPS coordinates (latitude, longitude).</span>
          </span>
          <span className='font-mono text-2xl font-bold leading-none tabular-nums text-white'>{points.length}</span>
          <ChevronDown size={18} className={clsx('shrink-0 text-white/50 transition-transform', open && 'rotate-180')} aria-hidden='true' />
        </span>
      </button>

      {open && (
        <div id='route-points-list' className='border-t border-white/10'>
          {points.length === 0 ? (
            <p className='p-4 text-sm text-white/50'>No points yet. Each tap on the map adds one here.</p>
          ) : (
            <ol className='max-h-96 divide-y divide-white/10 overflow-y-auto'>
              {points.map((point, index) => {
                const kind = index === 0 ? 'start' : index === lastIndex ? 'finish' : 'via'
                const name = kind === 'start' ? 'Start' : kind === 'finish' ? (isLoop ? 'Finish, back at the start' : 'Finish') : `Point ${index + 1}`
                return (
                  // Points have no identity beyond their place in the run.
                  <li key={`${index}:${point.lng},${point.lat}`} className='flex items-center gap-3 py-1.5 pl-4 pr-2'>
                    <PointBadge kind={kind} number={index + 1} />
                    <div className='min-w-0 flex-1'>
                      <p className='line-clamp-1 text-sm font-semibold text-white'>
                        {name}
                        {index > 0 && !point.snap && <span className='ml-2 text-xs font-normal text-white/45'>straight line</span>}
                      </p>
                      <p className='font-mono text-xs tabular-nums text-white/60'>
                        {point.lat.toFixed(COORDINATE_DECIMALS)}, {point.lng.toFixed(COORDINATE_DECIMALS)}
                      </p>
                    </div>
                    <button type='button' className={ICON_BUTTON} onClick={() => onMove(index, -1)} disabled={busy || index === 0} aria-label={`Move ${name} earlier`}>
                      <ArrowUp size={16} aria-hidden='true' />
                    </button>
                    <button type='button' className={ICON_BUTTON} onClick={() => onMove(index, 1)} disabled={busy || index === lastIndex} aria-label={`Move ${name} later`}>
                      <ArrowDown size={16} aria-hidden='true' />
                    </button>
                    <button type='button' className={clsx(ICON_BUTTON, 'hover:text-red-300')} onClick={() => onRemove(index)} disabled={busy} aria-label={`Remove ${name}`}>
                      <Trash2 size={15} aria-hidden='true' />
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}
