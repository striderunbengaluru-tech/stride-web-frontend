// Shared controls for the admin list pages (Events, Users). One restrained
// vocabulary — hairline borders, small radii, quiet hover — so the pages read
// as one tool. Brand yellow is kept for primary actions and focus; a selected
// filter is marked with a lighter surface instead, so a toolbar full of
// filters doesn't compete with the one button that matters.

import type { ReactNode } from 'react'
import clsx from 'clsx'
import { ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'

/** 44px on touch screens, denser once there is a pointer. */
export const CONTROL_HEIGHT = 'min-h-11 sm:min-h-9'

export const CONTROL_SURFACE =
  'rounded-md border border-white/10 bg-white/3 text-sm text-white transition-colors hover:border-white/20 focus:outline-none focus-visible:border-white/40 focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/30'

/** A bordered list: rows separated by hairlines, no per-row cards. */
export const LIST_SURFACE = 'rounded-lg border border-white/10 divide-y divide-white/10'

export const ROW_HOVER = 'transition-colors hover:bg-white/3'

/** Ghost icon button — 44px on touch, 32px with a pointer. */
export const ICON_BUTTON =
  'inline-flex size-11 sm:size-8 shrink-0 items-center justify-center rounded-md text-white/45 transition-colors hover:bg-white/8 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40'

/** Small caption above a value or a control. */
export const FIELD_LABEL = 'text-[11px] font-medium text-white/45'

export type SegmentOption<T extends string> = { value: T; label: string; count?: number; icon?: React.ReactNode }

/** A single-choice filter shown as adjoining segments. */
export function Segmented<T extends string>({ label, options, value, onChange, className }: {
  /** Accessible name for the group, e.g. "Filter by status". */
  label: string
  options: readonly SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div
      role='group'
      aria-label={label}
      className={clsx('flex flex-wrap gap-0.5 rounded-md border border-white/10 bg-white/3 p-0.5', className)}
    >
      {options.map(option => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type='button'
            onClick={() => onChange(option.value)}
            aria-pressed={selected}
            className={clsx(
              'inline-flex min-h-10 sm:min-h-8 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40',
              selected ? 'bg-white/12 text-white' : 'text-white/50 hover:text-white',
            )}
          >
            {option.icon}
            {option.label}
            {option.count !== undefined && (
              <span className={clsx('font-mono tabular-nums', selected ? 'text-white/60' : 'text-white/30')}>
                {option.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function SearchField({ id, label, placeholder, value, onChange, className }: {
  id: string
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <div className={clsx('relative', className)}>
      <label htmlFor={id} className='sr-only'>{label}</label>
      <Search size={14} className='pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/35' aria-hidden='true' />
      <input
        id={id}
        type='search'
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        className={clsx(CONTROL_SURFACE, CONTROL_HEIGHT, 'w-full pl-9 pr-3 py-2 placeholder:text-white/30')}
      />
    </div>
  )
}

export type SelectOption = { value: string; label: string }

/**
 * A native select in the shared control style. Pass `allLabel` for a leading
 * "no filter" option; a select holding a non-empty value is drawn as active.
 */
export function AdminSelect({ id, label, hideLabel = false, value, allLabel, options, onChange, icon, className }: {
  id: string
  label: string
  /** Keep the label for screen readers only — for toolbars where the options name the control. */
  hideLabel?: boolean
  value: string
  allLabel?: string
  options: readonly SelectOption[]
  onChange: (value: string) => void
  icon?: ReactNode
  className?: string
}) {
  const active = allLabel !== undefined && value !== ''
  return (
    <div className={clsx('min-w-0', className)}>
      <label
        htmlFor={id}
        title={label}
        className={hideLabel ? 'sr-only' : clsx(FIELD_LABEL, 'mb-1 block line-clamp-1')}
      >
        {label}
      </label>
      <div className='relative'>
        {icon && (
          <span className='pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/35' aria-hidden='true'>
            {icon}
          </span>
        )}
        <select
          id={id}
          value={value}
          onChange={e => onChange(e.target.value)}
          className={clsx(
            CONTROL_SURFACE, CONTROL_HEIGHT,
            'w-full cursor-pointer appearance-none py-2 pr-8',
            icon ? 'pl-9' : 'pl-3',
            active && 'border-white/35 bg-white/8',
          )}
        >
          {allLabel !== undefined && <option value='' className='bg-stride-purple-primary'>{allLabel}</option>}
          {options.map(option => (
            <option key={option.value} value={option.value} className='bg-stride-purple-primary'>{option.label}</option>
          ))}
        </select>
        <ChevronDown size={14} className='pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-white/35' aria-hidden='true' />
      </div>
    </div>
  )
}

export type StatItem = { label: string; value: string | number; hint?: string }

/** Headline numbers as one bordered strip with hairline dividers. */
export function StatStrip({ stats, className }: { stats: readonly StatItem[]; className?: string }) {
  return (
    <dl className={clsx('grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10 sm:grid-cols-4', className)}>
      {stats.map(stat => (
        <div key={stat.label} title={stat.hint} className='bg-stride-purple-primary px-4 py-3'>
          <dt className='text-xs text-white/45 line-clamp-2'>{stat.label}</dt>
          <dd className='mt-1 font-mono text-xl font-semibold tabular-nums text-white'>{stat.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Page title row: heading and summary on the left, the page's primary action on the right. */
export function AdminPageHeader({ title, summary, action }: { title: string; summary: string; action?: ReactNode }) {
  return (
    <div className='mb-5 flex flex-wrap items-end justify-between gap-3'>
      <div className='min-w-0'>
        <h1 className='text-2xl font-semibold tracking-tight text-white'>{title}</h1>
        <p className='mt-1 text-sm text-white/45'>{summary}</p>
      </div>
      {action}
    </div>
  )
}

/** Dashed-border placeholder for a list with nothing to show. */
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className='rounded-lg border border-dashed border-white/15 px-4 py-14 text-center text-sm text-white/45'>
      {children}
    </div>
  )
}

/**
 * The page numbers to show, elided around the current page so the control stays
 * a fixed width no matter how many pages exist. 'gap' renders as an ellipsis.
 */
function pageWindow(current: number, total: number): (number | 'gap')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const out: (number | 'gap')[] = [1]
  const from = Math.max(2, current - 1)
  const to = Math.min(total - 1, current + 1)

  if (from > 2) out.push('gap')
  for (let pageNo = from; pageNo <= to; pageNo++) out.push(pageNo)
  if (to < total - 1) out.push('gap')
  out.push(total)

  return out
}

const PAGER_STEP =
  'flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 rounded-md text-white/60 hover:text-white hover:bg-white/8 disabled:opacity-25 disabled:hover:bg-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40'

/**
 * Previous / numbered pages / next, with the range being shown. Renders nothing
 * for a single page. `compact` drops the numbered pages, for a pager that sits
 * in a toolbar above the list as well as below it.
 */
export function Pager({ label, page, totalPages, start, shown, total, onPage, compact = false, className }: {
  /** Names the list for screen readers, e.g. "Event list pages". */
  label: string
  /** 1-based. */
  page: number
  totalPages: number
  /** Index of the first item on this page, 0-based. */
  start: number
  /** How many items this page holds. */
  shown: number
  total: number
  onPage: (page: number) => void
  compact?: boolean
  className?: string
}) {
  if (totalPages <= 1) return null

  const range = `${(start + 1).toLocaleString('en-IN')}–${(start + shown).toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`

  return (
    <nav
      aria-label={label}
      className={clsx(
        'flex items-center gap-3',
        compact ? 'justify-end' : 'flex-col sm:flex-row sm:justify-between',
        className,
      )}
    >
      <p className={clsx('text-xs tabular-nums text-white/45', !compact && 'order-2 sm:order-1')}>
        {compact ? range : `Showing ${range}`}
      </p>

      <div className={clsx('flex items-center gap-1', !compact && 'order-1 sm:order-2')}>
        <button type='button' onClick={() => onPage(page - 1)} disabled={page === 1} aria-label='Previous page' className={PAGER_STEP}>
          <ChevronLeft size={16} aria-hidden='true' />
        </button>

        {/* Numbered pages need room: at 375px they cannot all fit at a 44px
            touch target, so narrow screens get a plain counter instead. */}
        {!compact && (
          <div className='hidden sm:flex items-center gap-1'>
            {pageWindow(page, totalPages).map((item, i) =>
              item === 'gap' ? (
                <span key={`gap-${i}`} className='px-1 text-xs text-white/25' aria-hidden='true'>…</span>
              ) : (
                <button
                  key={item}
                  type='button'
                  onClick={() => onPage(item)}
                  aria-label={`Page ${item}`}
                  aria-current={item === page ? 'page' : undefined}
                  className={clsx(
                    'min-w-9 min-h-9 rounded-md text-xs font-medium tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40',
                    item === page ? 'bg-white/12 text-white' : 'text-white/60 hover:text-white hover:bg-white/8',
                  )}
                >
                  {item}
                </button>
              )
            )}
          </div>
        )}

        <p className={clsx('px-2 text-xs font-medium tabular-nums text-white/60', !compact && 'sm:hidden')} aria-live='polite'>
          Page {page} of {totalPages}
        </p>

        <button type='button' onClick={() => onPage(page + 1)} disabled={page === totalPages} aria-label='Next page' className={PAGER_STEP}>
          <ChevronRight size={16} aria-hidden='true' />
        </button>
      </div>
    </nav>
  )
}
