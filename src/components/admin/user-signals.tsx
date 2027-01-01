'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Banknote } from 'lucide-react'
import clsx from 'clsx'
import { MIN_SIGNUPS_FOR_RATE, runRecency, showUpBucket, showUpPercent, type RunRecencyKey, type ShowUpBucketKey, type UserStats } from '@/lib/admin/user-stats'
import { formatDateNumericIST } from '@/lib/utils/ist'

// The per-runner signals shown beside a name on every admin list: run recency,
// show-up rate and the paid-user mark. Each is a real button that opens a small
// card with the numbers behind it — on hover or keyboard focus with a
// mouse and keyboard, and on tap (tap again to hide) on a phone.

const VIEWPORT_MARGIN = 8
const CARD_GAP = 6

/**
 * A small badge that opens a card. The card is portalled to <body> and fixed
 * to the viewport, so no row, list or panel can clip it or stack above it, and
 * it is only mounted while open — hundreds of these sit in one attendee list.
 */
function SignalBadge({ label, className, children, card }: {
  /** Full sentence: the badge's accessible name. */
  label: string
  className: string
  children: ReactNode
  /** What the card shows. */
  card: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  // A tap fires focus and then click. Without this, focus would open the card
  // and the click that follows would immediately toggle it shut again.
  const touching = useRef(false)
  const cardId = useId()

  useEffect(() => {
    if (!open) return
    // Tap-away closes it. iOS Safari does not focus a tapped button, so blur
    // alone would leave the card stuck open there.
    function onPointerDown(e: PointerEvent) {
      if (buttonRef.current && !buttonRef.current.contains(e.target as Node)) setOpen(false)
    }
    // The card is fixed to the viewport; once the page moves it no longer
    // points at its badge, so it goes.
    const close = () => setOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  // Place the card under the badge, flipped above it or slid sideways when it
  // would leave the viewport. Written straight to the node: the position
  // depends on the card's measured box, which only exists after it has rendered.
  useLayoutEffect(() => {
    const cardEl = cardRef.current
    const button = buttonRef.current
    if (!open || !cardEl || !button) return
    const anchor = button.getBoundingClientRect()
    const box = cardEl.getBoundingClientRect()
    const maxLeft = window.innerWidth - box.width - VIEWPORT_MARGIN
    const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, maxLeft))
    const below = anchor.bottom + CARD_GAP
    const fitsBelow = below + box.height <= window.innerHeight - VIEWPORT_MARGIN
    const top = fitsBelow ? below : Math.max(VIEWPORT_MARGIN, anchor.top - CARD_GAP - box.height)
    cardEl.style.left = `${left}px`
    cardEl.style.top = `${top}px`
    cardEl.style.visibility = 'visible'
  }, [open])

  return (
    <span
      className='inline-flex shrink-0'
      onMouseEnter={() => { if (!touching.current) setOpen(true) }}
      onMouseLeave={() => { if (!touching.current) setOpen(false) }}
    >
      <button
        ref={buttonRef}
        type='button'
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? cardId : undefined}
        onPointerDown={e => { touching.current = e.pointerType !== 'mouse' }}
        onFocus={() => { if (!touching.current) setOpen(true) }}
        onBlur={() => setOpen(false)}
        onClick={e => {
          // The badge sits inside rows that expand on click.
          e.stopPropagation()
          // A tap shows and hides; a mouse click or Enter only ever shows,
          // since hover or focus has already opened the card by then.
          setOpen(prev => (touching.current ? !prev : true))
        }}
        onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
        className={clsx(
          // The pseudo-element widens the tap area without changing row height.
          'relative inline-flex h-5 items-center gap-1 rounded border px-1.5 font-mono text-[10px] font-semibold leading-none tabular-nums cursor-help',
          'after:absolute after:-inset-2 after:content-[""]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stride-yellow-accent',
          className,
        )}
      >
        {children}
      </button>
      {open && createPortal(
        <div
          ref={cardRef}
          id={cardId}
          role='tooltip'
          // Hidden until the layout effect has placed it, so it never flashes
          // in the corner first. Above every modal and sticky bar in the admin.
          className='pointer-events-none invisible fixed left-0 top-0 z-[1000] w-60 max-w-[calc(100vw-1rem)] rounded-lg border border-white/15 bg-stride-purple-primary p-3 text-left font-sans shadow-2xl'
        >
          {card}
        </div>,
        document.body,
      )}
    </span>
  )
}

// ── Donut ────────────────────────────────────────────────────────────────────

// A radius that makes the circumference exactly 100, so a share in percent is
// the dash length with no further arithmetic.
const DONUT_RADIUS = 15.9155
const DONUT_CENTRE = 18

/** A two-part ring: `value` of `total` drawn in `arcClass`, the rest as a faint track. */
function Donut({ value, total, arcClass, centre }: {
  value: number
  total: number
  /** A Tailwind stroke class for the filled arc. */
  arcClass: string
  /** Short text for the middle of the ring. */
  centre: string
}) {
  const share = total > 0 ? Math.min(100, (value / total) * 100) : 0
  return (
    <div className='relative size-16 shrink-0' aria-hidden='true'>
      <svg viewBox='0 0 36 36' className='size-full -rotate-90'>
        <circle cx={DONUT_CENTRE} cy={DONUT_CENTRE} r={DONUT_RADIUS} fill='none' strokeWidth='4' className='stroke-white/12' />
        {share > 0 && (
          <circle
            cx={DONUT_CENTRE}
            cy={DONUT_CENTRE}
            r={DONUT_RADIUS}
            fill='none'
            strokeWidth='4'
            strokeLinecap={share < 100 ? 'round' : 'butt'}
            strokeDasharray={`${share} ${100 - share}`}
            className={arcClass}
          />
        )}
      </svg>
      <span className='absolute inset-0 flex items-center justify-center font-mono text-xs font-semibold tabular-nums text-white'>
        {centre}
      </span>
    </div>
  )
}

type LegendRow = { label: string; value: number; dotClass: string }

/** The card body both badges share: a title, a donut, its legend and one line of context. */
function SignalCard({ title, donut, rows, note }: {
  title: string
  donut: ReactNode
  rows: LegendRow[]
  note: string
}) {
  return (
    <>
      <p className='text-[11px] font-medium text-white/50'>{title}</p>
      <div className='mt-2 flex items-center gap-3'>
        {donut}
        <ul className='min-w-0 flex-1 space-y-1'>
          {rows.map(row => (
            <li key={row.label} className='flex items-center gap-2 text-xs text-white/75'>
              <span className={clsx('size-2 shrink-0 rounded-full', row.dotClass)} aria-hidden='true' />
              <span className='line-clamp-1 flex-1'>{row.label}</span>
              <span className='font-mono font-semibold tabular-nums text-white'>{row.value}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className='mt-2.5 border-t border-white/10 pt-2 text-[11px] leading-snug text-white/55'>{note}</p>
    </>
  )
}

const TRACK_DOT = 'bg-white/25'

// ── Paid ─────────────────────────────────────────────────────────────────────

/** Green "P": this runner has paid for at least one event. Renders nothing otherwise. */
export function PaidBadge({ paidEvents, confirmedEvents }: { paidEvents: number; confirmedEvents: number }) {
  if (paidEvents <= 0) return null
  const freeEvents = Math.max(0, confirmedEvents - paidEvents)
  const eventWord = paidEvents === 1 ? 'event' : 'events'

  return (
    <SignalBadge
      label={`Paid user: has paid for ${paidEvents} of ${confirmedEvents} confirmed events.`}
      className='border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
      card={
        <SignalCard
          title='Paid events'
          donut={<Donut value={paidEvents} total={confirmedEvents} arcClass='stroke-emerald-400' centre={String(paidEvents)} />}
          rows={[
            { label: 'Paid', value: paidEvents, dotClass: 'bg-emerald-400' },
            { label: 'Free', value: freeEvents, dotClass: TRACK_DOT },
          ]}
          note={`Paid for ${paidEvents} ${eventWord} out of ${confirmedEvents} confirmed ${confirmedEvents === 1 ? 'registration' : 'registrations'}.`}
        />
      }
    >
      <Banknote size={11} aria-hidden='true' />
      P
    </SignalBadge>
  )
}

// ── Show-up ──────────────────────────────────────────────────────────────────

const BUCKET_TONE: Record<ShowUpBucketKey, string> = {
  '80': 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  '60': 'border-lime-400/30 bg-lime-400/10 text-lime-300',
  '40': 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  '20': 'border-orange-400/30 bg-orange-400/10 text-orange-300',
  '0': 'border-red-400/30 bg-red-400/10 text-red-300',
  na: 'border-white/15 bg-white/5 text-white/45',
}

/** The donut arc and legend dot for each band, matching the badge's own colour. */
const BUCKET_CHART: Record<ShowUpBucketKey, { arc: string; dot: string }> = {
  '80': { arc: 'stroke-emerald-400', dot: 'bg-emerald-400' },
  '60': { arc: 'stroke-lime-400', dot: 'bg-lime-400' },
  '40': { arc: 'stroke-amber-400', dot: 'bg-amber-400' },
  '20': { arc: 'stroke-orange-400', dot: 'bg-orange-400' },
  '0': { arc: 'stroke-red-400', dot: 'bg-red-400' },
  na: { arc: 'stroke-white/45', dot: 'bg-white/45' },
}

/** "83%" — or "NA" until the runner has enough finished sign-ups to judge. */
export function ShowUpBadge({ stats }: { stats: Pick<UserStats, 'signups' | 'checkIns'> }) {
  const percent = showUpPercent(stats)
  const bucket = showUpBucket(stats)
  const chart = BUCKET_CHART[bucket]
  const missed = Math.max(0, stats.signups - stats.checkIns)
  const label = percent === null
    ? `Show-up rate: not available yet. Needs ${MIN_SIGNUPS_FOR_RATE} finished sign-ups, has ${stats.signups}.`
    : `Show-up rate ${percent}%: checked in to ${stats.checkIns} of ${stats.signups} finished sign-ups.`
  const note = percent === null
    ? `No rate yet: it needs ${MIN_SIGNUPS_FOR_RATE} finished sign-ups, and this runner has ${stats.signups}.`
    : `Checked in to ${stats.checkIns} of ${stats.signups} finished sign-ups.`

  return (
    <SignalBadge
      label={label}
      className={BUCKET_TONE[bucket]}
      card={
        <SignalCard
          title='Show-up rate'
          donut={<Donut value={stats.checkIns} total={stats.signups} arcClass={chart.arc} centre={percent === null ? 'NA' : `${percent}%`} />}
          rows={[
            { label: 'Showed up', value: stats.checkIns, dotClass: chart.dot },
            { label: 'Missed', value: missed, dotClass: TRACK_DOT },
          ]}
          note={note}
        />
      }
    >
      {percent === null ? 'NA' : `${percent}%`}
    </SignalBadge>
  )
}

// ── Run recency ──────────────────────────────────────────────────────────────

const RECENCY_TONE: Record<RunRecencyKey, string> = {
  active: 'border-emerald-400/30 bg-emerald-400/10',
  cooling: 'border-lime-400/30 bg-lime-400/10',
  lapsed: 'border-orange-400/30 bg-orange-400/10',
  never: 'border-white/15 bg-white/5',
}

function daysAgoText(days: number): string {
  if (days === 0) return 'today'
  return days === 1 ? '1 day ago' : `${days} days ago`
}

/**
 * A smiley for how recently the runner last checked in to a run. Takes the day
 * count from the server rather than reading the clock here, so the badge and
 * the filter beside it can never disagree about which band a runner is in.
 */
export function RunRecencyBadge({ daysSinceRun, lastRunAt }: { daysSinceRun: number | null; lastRunAt: string | null }) {
  const band = runRecency(daysSinceRun)
  const headline = daysSinceRun === null ? 'No runs yet' : `Last ran ${daysAgoText(daysSinceRun)}`
  const detail = lastRunAt && daysSinceRun !== null
    ? `Last check-in on ${formatDateNumericIST(lastRunAt)}.`
    : 'Has never checked in to a run.'

  return (
    <SignalBadge
      label={`${band.label}. ${detail}`}
      className={RECENCY_TONE[band.key]}
      card={
        <>
          <p className='text-[11px] font-medium text-white/50'>Last run</p>
          <div className='mt-2 flex items-center gap-3'>
            <span className='flex size-12 shrink-0 items-center justify-center rounded-full bg-white/8 text-2xl leading-none' aria-hidden='true'>
              {band.emoji}
            </span>
            <div className='min-w-0 flex-1'>
              <p className='text-sm font-semibold text-white'>{headline}</p>
              <p className='mt-0.5 text-xs text-white/60'>{band.label}</p>
            </div>
          </div>
          <p className='mt-2.5 border-t border-white/10 pt-2 text-[11px] leading-snug text-white/55'>{detail}</p>
        </>
      }
    >
      <span className='font-sans text-xs leading-none' aria-hidden='true'>{band.emoji}</span>
    </SignalBadge>
  )
}
