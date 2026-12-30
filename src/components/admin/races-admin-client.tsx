'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { Pencil, Trash2, Link2, Check, Calendar, MapPin, Building2, ChevronDown, ChevronUp, Tag, ExternalLink } from 'lucide-react'
import { deleteRaceAction } from '@/lib/actions/admin-races'
import { EmptyState, FIELD_LABEL, ICON_BUTTON, LIST_SURFACE, ROW_HOVER, SearchField, Segmented } from '@/components/admin/admin-ui'
import { PendingButton } from '@/components/admin/pending-button'
import { formatDateNumericIST, formatTimeIST, istDayKey } from '@/lib/utils/ist'
import { distanceLabel, sortDistances, type RaceStatus } from '@/types/race'

export type AdminRaceRow = {
  id: string
  name: string
  slug: string
  status: RaceStatus
  raceDate: string
  hasStartTime: boolean
  registrationDeadline: string | null
  city: string
  venue: string | null
  organizer: string | null
  distances: string[]
  registrationUrl: string | null
  couponCode: string | null
  discountPercent: number | null
  thumbUrl: string | null
  createdAt: string
  updatedAt: string
  createdBy: string | null
  updatedBy: string | null
}

type StatusFilter = 'ALL' | RaceStatus

const STATUS_LABEL: Record<RaceStatus, string> = {
  PUBLISHED: 'Published', DRAFT: 'Draft', CANCELLED: 'Cancelled',
}

/** Status reads as a coloured dot beside plain text, the same as the Events list. */
const STATUS_DOT: Record<RaceStatus, string> = {
  PUBLISHED: 'bg-emerald-400',
  DRAFT: 'bg-white/40',
  CANCELLED: 'bg-red-400',
}

/** Outline tag for the secondary flags on a row (link, coupon). */
const TAG = 'inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-px text-[10px] font-medium uppercase tracking-wide'

const STATUS_FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'CANCELLED', label: 'Cancelled' },
]

// Icon buttons whose colours differ from the shared ghost button. Spelled out
// in full rather than layered on ICON_BUTTON, where two text colours would
// compete and the stylesheet order, not the class order, would pick the winner.
const ICON_SHAPE =
  'inline-flex size-11 sm:size-8 shrink-0 items-center justify-center rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40'
const ICON_BUTTON_DANGER = `${ICON_SHAPE} text-white/45 hover:bg-red-500/15 hover:text-red-400`
const ICON_BUTTON_DONE = `${ICON_SHAPE} bg-emerald-500/15 text-emerald-400`

const DETAIL_LABEL = clsx(FIELD_LABEL, 'mb-1')
const DETAIL_ACTION =
  'flex items-center gap-1.5 px-3 rounded-md border border-white/15 text-white/80 text-xs font-medium hover:border-white/30 hover:text-white transition-colors min-h-11 sm:min-h-9'

const SITE_URL = 'https://www.strideclub.in'
const COPIED_RESET_MS = 2000

function fmtDateTime(d: string | null) {
  if (!d) return '—'
  return `${formatDateNumericIST(d)}, ${formatTimeIST(d)}`
}

function CopyLinkButton({ slug }: { slug: string }) {
  const [copied, setCopied] = useState(false)
  function handleCopy(e: React.MouseEvent) {
    e.preventDefault()
    void navigator.clipboard.writeText(`${SITE_URL}/race-calendar/${slug}`).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), COPIED_RESET_MS)
    })
  }
  return (
    <button
      type='button'
      onClick={handleCopy}
      title={copied ? 'Copied!' : 'Copy race link'}
      aria-label={copied ? 'Race link copied' : 'Copy race link'}
      className={copied ? ICON_BUTTON_DONE : ICON_BUTTON}
    >
      {copied ? <Check size={14} /> : <Link2 size={14} />}
    </button>
  )
}

function DeleteModal({ race, onClose }: { race: AdminRaceRow; onClose: () => void }) {
  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4' onClick={onClose}>
      <div className='bg-stride-purple-primary border border-white/15 rounded-lg p-6 w-full max-w-sm shadow-2xl' onClick={e => e.stopPropagation()}>
        <div className='w-12 h-12 rounded-full bg-red-500/15 flex items-center justify-center mb-4'>
          <Trash2 size={20} className='text-red-400' />
        </div>
        <h2 className='text-white font-semibold text-base mb-1'>Delete race?</h2>
        <p className='text-white/60 text-sm mb-1'>
          <span className='text-white font-medium'>&ldquo;{race.name}&rdquo;</span> will be permanently deleted.
        </p>
        <p className='text-white/40 text-xs mb-6'>Its posters are removed from storage too. This cannot be undone.</p>
        <div className='flex gap-3'>
          <button type='button' onClick={onClose} className='flex-1 py-2.5 rounded-md border border-white/15 text-white/70 text-sm hover:border-white/30 transition-colors min-h-11'>
            Cancel
          </button>
          <form action={deleteRaceAction.bind(null, race.id)} className='flex-1'>
            <PendingButton
              className='w-full py-2.5 rounded-md bg-red-500 hover:bg-red-600 text-white font-semibold text-sm transition-colors disabled:opacity-60 min-h-11'
              pendingLabel='Deleting…'
            >
              Delete
            </PendingButton>
          </form>
        </div>
      </div>
    </div>
  )
}

export function RacesAdminClient({ races, todayKey }: { races: AdminRaceRow[]; todayKey: string }) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [deleteTarget, setDeleteTarget] = useState<AdminRaceRow | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const statusCounts = useMemo(() => ({
    ALL:       races.length,
    PUBLISHED: races.filter(r => r.status === 'PUBLISHED').length,
    DRAFT:     races.filter(r => r.status === 'DRAFT').length,
    CANCELLED: races.filter(r => r.status === 'CANCELLED').length,
  }), [races])

  const filtered = useMemo(() => {
    let result = races
    if (statusFilter !== 'ALL') result = result.filter(r => r.status === statusFilter)
    const q = search.trim().toLowerCase()
    if (q) result = result.filter(r =>
      r.name.toLowerCase().includes(q) ||
      r.slug.toLowerCase().includes(q) ||
      r.city.toLowerCase().includes(q) ||
      r.organizer?.toLowerCase().includes(q)
    )
    return result
  }, [races, search, statusFilter])

  return (
    <>
      {deleteTarget && <DeleteModal race={deleteTarget} onClose={() => setDeleteTarget(null)} />}

      <div className='space-y-4'>
        <div className='flex flex-col sm:flex-row gap-2'>
          <SearchField
            id='race-search'
            label='Search races'
            placeholder='Search name, city or organiser…'
            value={search}
            onChange={setSearch}
            className='flex-1'
          />
          <Segmented
            label='Filter by status'
            options={STATUS_FILTERS.map(f => ({ ...f, count: statusCounts[f.value] }))}
            value={statusFilter}
            onChange={setStatusFilter}
            className='shrink-0'
          />
        </div>

        {filtered.length === 0 && (
          <EmptyState>
            {search || statusFilter !== 'ALL' ? 'No races match your search.' : 'No races yet. Add the first one.'}
          </EmptyState>
        )}

        <div className={clsx(LIST_SURFACE, filtered.length === 0 && 'hidden')}>
          {filtered.map(race => {
            const isExpanded = expandedId === race.id
            const isPast = istDayKey(race.raceDate) < todayKey
            const dateLabel = `${formatDateNumericIST(race.raceDate)}${race.hasStartTime ? ` · ${formatTimeIST(race.raceDate)}` : ''}`

            return (
              <div key={race.id}>
                <div className={clsx('flex items-center gap-3 px-4 py-3', ROW_HOVER)}>
                  <div className='w-14 sm:w-16 aspect-3/4 shrink-0 rounded-md overflow-hidden bg-white/3 border border-white/10'>
                    {race.thumbUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={race.thumbUrl} alt={race.name} className='w-full h-full object-cover' loading='lazy' />
                    ) : (
                      <div className='w-full h-full flex items-center justify-center text-white/15 text-xl'>🏁</div>
                    )}
                  </div>

                  <div className='flex-1 min-w-0'>
                    <div className='flex items-center gap-x-2 gap-y-1 flex-wrap'>
                      <p className='text-white font-medium text-sm line-clamp-1'>{race.name}</p>
                      <span className='inline-flex shrink-0 items-center gap-1.5 text-xs text-white/60'>
                        <span className={clsx('size-1.5 rounded-full', STATUS_DOT[race.status])} aria-hidden='true' />
                        {isPast && race.status === 'PUBLISHED' ? 'Completed' : STATUS_LABEL[race.status]}
                      </span>
                      {race.registrationUrl && (
                        <span title='This race has a registration link.' className={clsx(TAG, 'border-white/15 text-white/60')}>
                          <Link2 size={9} aria-hidden='true' />
                          Link
                        </span>
                      )}
                      {race.couponCode && (
                        <span title='Stride runners get a coupon code for this race.' className={clsx(TAG, 'border-stride-yellow-accent/30 text-stride-yellow-accent')}>
                          <Tag size={9} aria-hidden='true' />
                          Coupon{race.discountPercent ? ` · ${race.discountPercent}% off` : ''}
                        </span>
                      )}
                    </div>

                    <div className='flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5'>
                      <span className='flex items-center gap-1 text-white/40 text-xs'>
                        <Calendar size={10} className='shrink-0' />
                        {dateLabel}
                      </span>
                      <span className='flex items-center gap-1 text-white/40 text-xs min-w-0 max-w-45'>
                        <MapPin size={10} className='shrink-0' />
                        <span className='truncate'>{race.city}</span>
                      </span>
                      <span className='text-white/40 text-xs truncate max-w-60'>
                        {sortDistances(race.distances).map(distanceLabel).join(' · ')}
                      </span>
                    </div>
                  </div>

                  <div className='hidden sm:flex items-center gap-1 shrink-0'>
                    <Link href={`/admin/race-calendar/${race.id}/edit`} title='Edit race' aria-label={`Edit ${race.name}`} className={ICON_BUTTON}>
                      <Pencil size={14} />
                    </Link>
                    <CopyLinkButton slug={race.slug} />
                    <button type='button' onClick={() => setDeleteTarget(race)} title='Delete race' aria-label={`Delete ${race.name}`} className={ICON_BUTTON_DANGER}>
                      <Trash2 size={14} />
                    </button>
                    <button type='button' onClick={() => setExpandedId(isExpanded ? null : race.id)} className={ICON_BUTTON} aria-expanded={isExpanded} aria-label={isExpanded ? 'Collapse' : 'Expand'}>
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>

                  <button type='button' onClick={() => setExpandedId(isExpanded ? null : race.id)} className={clsx(ICON_BUTTON, 'sm:hidden')} aria-expanded={isExpanded} aria-label={isExpanded ? 'Collapse' : 'Expand'}>
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>

                <div className='sm:hidden flex items-center justify-end gap-1 px-4 pb-2'>
                  <Link href={`/admin/race-calendar/${race.id}/edit`} title='Edit' aria-label={`Edit ${race.name}`} className={ICON_BUTTON}>
                    <Pencil size={13} />
                  </Link>
                  <CopyLinkButton slug={race.slug} />
                  <button type='button' onClick={() => setDeleteTarget(race)} title='Delete' aria-label={`Delete ${race.name}`} className={ICON_BUTTON_DANGER}>
                    <Trash2 size={13} />
                  </button>
                </div>

                {isExpanded && (
                  <div className='border-t border-white/10 px-4 py-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs'>
                    <div>
                      <p className={DETAIL_LABEL}>Slug</p>
                      <p className='text-white/60 font-mono'>{race.slug}</p>
                    </div>
                    <div>
                      <p className={DETAIL_LABEL}>Venue</p>
                      <p className='text-white/60'>{[race.venue, race.city].filter(Boolean).join(', ')}</p>
                    </div>
                    {race.organizer && (
                      <div>
                        <p className={DETAIL_LABEL}>Organiser</p>
                        <p className='text-white/60 flex items-center gap-1.5'><Building2 size={11} /> {race.organizer}</p>
                      </div>
                    )}
                    <div>
                      <p className={DETAIL_LABEL}>Registration deadline</p>
                      <p className='text-white/60'>{race.registrationDeadline ? `${fmtDateTime(race.registrationDeadline)} IST` : '—'}</p>
                    </div>
                    {race.registrationUrl && (
                      <div className='sm:col-span-2'>
                        <p className={DETAIL_LABEL}>Registration link</p>
                        <a href={race.registrationUrl} target='_blank' rel='noopener noreferrer nofollow' className='text-stride-yellow-accent/80 hover:text-stride-yellow-accent break-all inline-flex items-center gap-1'>
                          {race.registrationUrl} <ExternalLink size={10} className='shrink-0' />
                        </a>
                      </div>
                    )}
                    {race.couponCode && (
                      <div>
                        <p className={DETAIL_LABEL}>Coupon code</p>
                        <p className='text-white font-mono font-bold'>
                          {race.couponCode}
                          {race.discountPercent && <span className='ml-2 text-stride-yellow-accent text-xs font-sans'>{race.discountPercent}% off</span>}
                        </p>
                      </div>
                    )}
                    <div>
                      <p className={DETAIL_LABEL}>Shareable link</p>
                      <p className='text-white/40 font-mono break-all'>{SITE_URL}/race-calendar/{race.slug}</p>
                    </div>
                    <div>
                      <p className={DETAIL_LABEL}>Created by</p>
                      <p className='text-white/60'>{race.createdBy ?? '—'}</p>
                      <p className='text-white/30 mt-0.5'>{fmtDateTime(race.createdAt)}</p>
                    </div>
                    <div>
                      <p className={DETAIL_LABEL}>Last modified by</p>
                      <p className='text-white/60'>{race.updatedBy ?? '—'}</p>
                      <p className='text-white/30 mt-0.5'>{fmtDateTime(race.updatedAt)}</p>
                    </div>
                    <div className='sm:col-span-2 flex gap-2 pt-1'>
                      <Link href={`/admin/race-calendar/${race.id}/edit`} className={DETAIL_ACTION}>
                        <Pencil size={11} /> Edit race
                      </Link>
                      <a href={`/race-calendar/${race.slug}`} target='_blank' rel='noopener noreferrer' className={DETAIL_ACTION}>
                        <Link2 size={11} /> View public page
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
