'use client'

import { useState, useMemo, useRef, useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import clsx from 'clsx'
import { Pencil, Trash2, Link2, Check, Calendar, MapPin, ChevronDown, ChevronUp, TriangleAlert, Star, PauseCircle, UserCheck, ImageOff, ExternalLink } from 'lucide-react'
import { deleteEventAction } from '@/lib/actions/admin'
import { PendingButton } from '@/components/admin/pending-button'
import { formatDateNumericIST, formatTimeIST } from '@/lib/utils/ist'
import { EventRegistrationsPanel } from '@/components/admin/event-registrations-panel'
import type { EventWithAttendees } from '@/types/admin-registrations'
import { SlayBadge } from '@/components/slay/slay-badge'
import { EmptyState, FIELD_LABEL, ICON_BUTTON, LIST_SURFACE, Pager, ROW_HOVER, SearchField, Segmented, type SegmentOption } from '@/components/admin/admin-ui'
import {
  ADMIN_EVENTS_PAGE_SIZE, EVENT_CLUB_FILTERS, EVENT_STATUS_FILTERS, eventListQueryString, filterByClub, filterEventList, pageOf,
  type EventClubFilter, type EventListQuery, type EventStatusFilter,
} from '@/lib/admin/event-list'

export type AdminEventRow = {
  id: string
  name: string
  subtitle: string | null
  slug: string
  status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED'
  eventDate: string | null
  endDate: string | null
  location: string | null
  pricePaise: number
  capacity: number | null
  confirmedCount: number
  /** Confirmed registrations scanned in at the event. */
  checkedInCount: number
  /** Invite-only applications still awaiting a decision. */
  appliedCount: number
  inviteOnly: boolean
  /** A Slay Run Club event; everything else is Stride's. */
  slay: boolean
  /** Admin has closed new sign-ups, whether or not capacity is reached. */
  registrationsClosed: boolean
  /** Resolved server-side so a package event reads "From ₹X", not "Free". */
  priceLabel: string
  isFree: boolean
  /** Packages are on but their spots don't add up to capacity — save is blocked. */
  spotsMismatch: boolean
  thumbUrl: string | null
  createdAt: string
  updatedAt: string
  /** Display-name snapshots. Null on events created before attribution existed. */
  createdBy: string | null
  updatedBy: string | null
}

type StatusFilter = EventStatusFilter

type ClubFilter = EventClubFilter

/** How long typing must pause before the URL (and so the server) is told. */
const URL_SYNC_DELAY_MS = 300

const CLUB_LABEL: Record<ClubFilter, string> = { ALL: 'All clubs', STRIDE: 'Stride', SLAY: 'Slay' }

const STATUS_LABEL: Record<StatusFilter, string> = {
  ALL: 'All', PUBLISHED: 'Published', DRAFT: 'Draft', CANCELLED: 'Cancelled',
}

/** Status reads as a coloured dot beside plain text — one mark per row, not a filled pill. */
const STATUS_DOT: Record<AdminEventRow['status'], string> = {
  PUBLISHED: 'bg-emerald-400',
  DRAFT: 'bg-white/40',
  CANCELLED: 'bg-red-400',
}

/** Outline tag for the secondary flags on a row (invite only, closed, awaiting…). */
const TAG = 'inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-px text-[10px] font-medium uppercase tracking-wide'

const SITE_URL = 'https://www.strideclub.in'

// IST-pinned — an admin abroad must see the same start time as the runners.
function fmtDate(d: string | null) {
  return d ? formatDateNumericIST(d) : null
}

function fmtTime(d: string | null) {
  return d ? formatTimeIST(d) : null
}

/** "06/08/2026, 04:20 pm" — the attribution rows want both halves in one line. */
function fmtDateTime(d: string | null) {
  if (!d) return '—'
  return `${formatDateNumericIST(d)}, ${formatTimeIST(d)}`
}

function CapacityBar({ confirmed, capacity }: { confirmed: number; capacity: number | null }) {
  if (!capacity) return <span className='text-white/50 text-xs font-mono tabular-nums'>{confirmed} registered</span>
  const pct = Math.min(100, Math.round((confirmed / capacity) * 100))
  const barColor = pct >= 90 ? 'bg-red-400' : pct >= 60 ? 'bg-stride-yellow-accent' : 'bg-emerald-400'
  return (
    <div className='flex items-center gap-2'>
      <div className='w-16 bg-white/10 rounded-full h-1 overflow-hidden'>
        <div className={`${barColor} h-1 rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
      <span className='text-white/60 text-xs font-mono tabular-nums'>{confirmed}/{capacity}</span>
    </div>
  )
}

function CheckedInCount({ count }: { count: number }) {
  return (
    <span className='flex items-center gap-1 text-white/45 text-xs font-mono tabular-nums'>
      <UserCheck size={11} className='text-emerald-400 shrink-0' aria-hidden='true' />
      {count} checked in
    </span>
  )
}

function CopyLinkButton({ slug }: { slug: string }) {
  const [copied, setCopied] = useState(false)
  function handleCopy(e: React.MouseEvent) {
    e.preventDefault()
    void navigator.clipboard.writeText(`${SITE_URL}/events/${slug}/`).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }
  return (
    <button
      type='button'
      onClick={handleCopy}
      title={copied ? 'Copied!' : 'Copy event link'}
      aria-label={copied ? 'Event link copied' : 'Copy event link'}
      className={clsx(ICON_BUTTON, copied && 'text-emerald-400 hover:text-emerald-400')}
    >
      {copied ? <Check size={14} aria-hidden='true' /> : <Link2 size={14} aria-hidden='true' />}
    </button>
  )
}

function DeleteModal({ event, onClose }: { event: AdminEventRow; onClose: () => void }) {
  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4' onClick={onClose}>
      <div
        role='dialog'
        aria-modal='true'
        aria-labelledby='delete-event-title'
        className='bg-stride-purple-primary border border-white/15 rounded-lg p-5 w-full max-w-sm shadow-2xl'
        onClick={e => e.stopPropagation()}
      >
        <h2 id='delete-event-title' className='text-white font-semibold text-base mb-1.5'>Delete event?</h2>
        <p className='text-white/60 text-sm mb-1'>
          <span className='text-white font-medium'>&ldquo;{event.name}&rdquo;</span> will be permanently deleted.
        </p>
        <p className='text-white/40 text-xs mb-5'>
          All content and images related to this event will be deleted. This cannot be undone.
        </p>
        <div className='flex gap-2'>
          <button
            type='button'
            onClick={onClose}
            className='flex-1 min-h-11 sm:min-h-9 rounded-md border border-white/15 text-white/70 text-sm hover:border-white/30 hover:text-white transition-colors'
          >
            Cancel
          </button>
          <form action={deleteEventAction.bind(null, event.id)} className='flex-1'>
            <PendingButton
              className='w-full min-h-11 sm:min-h-9 rounded-md bg-red-500 hover:bg-red-600 text-white font-semibold text-sm transition-colors disabled:opacity-60'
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

/** One labelled value in an expanded event's detail grid. */
function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className='min-w-0'>
      <p className={clsx(FIELD_LABEL, 'mb-1')}>{label}</p>
      {children}
    </div>
  )
}

type Props = {
  events: AdminEventRow[]
  /**
   * Attendees keyed by event id, for the events on the current page only. An
   * event missing here is one the server has not sent yet.
   */
  registrations: Record<string, EventWithAttendees>
  /** The list state the server rendered this page for, read from the URL. */
  initialQuery: EventListQuery
}

/** Stands in for an expanded event's participants while the server sends them. */
function RegistrationsSkeleton() {
  return (
    <div className='border-t border-white/10 px-4 py-4' role='status' aria-label='Loading participants'>
      <div className='grid grid-cols-2 sm:grid-cols-4 gap-2'>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className='h-14 rounded-md bg-white/5 animate-pulse' />
        ))}
      </div>
      <div className='mt-4 space-y-2'>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className='flex items-center gap-3'>
            <div className='size-9 shrink-0 rounded-full bg-white/8 animate-pulse' />
            <div className='h-4 flex-1 rounded bg-white/5 animate-pulse' />
          </div>
        ))}
      </div>
    </div>
  )
}

export function EventsAdminClient({ events, registrations, initialQuery }: Props) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const listTop = useRef<HTMLDivElement>(null)

  // The list state lives here so the list answers a keystroke at once; the URL
  // follows a moment later, and the server answers that with the participants
  // for whichever events are now on the page.
  const [query, setQuery] = useState<EventListQuery>(initialQuery)
  const { q: search, status: statusFilter, club: clubFilter } = query
  const [deleteTarget, setDeleteTarget] = useState<AdminEventRow | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (syncTimer.current) clearTimeout(syncTimer.current) }, [])

  function update(patch: Partial<EventListQuery>, delayMs = 0) {
    // Any change to what is listed starts again from the first page.
    const next: EventListQuery = { ...query, page: 1, ...patch }
    setQuery(next)
    if (syncTimer.current) clearTimeout(syncTimer.current)
    syncTimer.current = setTimeout(() => {
      startTransition(() => {
        router.replace(`/admin/events${eventListQueryString(next)}`, { scroll: false })
      })
    }, delayMs)
  }

  function goToPage(page: number) {
    update({ page })
    setExpandedId(null)
    listTop.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  const clubOptions = useMemo<SegmentOption<ClubFilter>[]>(() => {
    const slay = events.filter(e => e.slay).length
    const counts: Record<ClubFilter, number> = { ALL: events.length, STRIDE: events.length - slay, SLAY: slay }
    return EVENT_CLUB_FILTERS.map(key => ({ value: key, label: CLUB_LABEL[key], count: counts[key] }))
  }, [events])

  // The club filter narrows first, so the status counts beside it describe
  // what is actually on screen.
  const clubEvents = useMemo(() => filterByClub(events, clubFilter), [events, clubFilter])

  const statusOptions = useMemo<SegmentOption<StatusFilter>[]>(() =>
    EVENT_STATUS_FILTERS.map(key => ({
      value: key,
      label: STATUS_LABEL[key],
      count: key === 'ALL' ? clubEvents.length : clubEvents.filter(e => e.status === key).length,
    })), [clubEvents])

  const filtered = useMemo(
    () => filterEventList(events, { q: search, status: statusFilter, club: clubFilter }),
    [events, search, statusFilter, clubFilter],
  )
  const current = pageOf(filtered, query.page, ADMIN_EVENTS_PAGE_SIZE)

  const isNarrowed = Boolean(search) || statusFilter !== 'ALL' || clubFilter !== 'ALL'

  return (
    <>
      {deleteTarget && (
        <DeleteModal event={deleteTarget} onClose={() => setDeleteTarget(null)} />
      )}

      <div ref={listTop} className='space-y-3 scroll-mt-4'>
        {/* Search + club + status filters */}
        <div className='flex flex-col lg:flex-row gap-2'>
          <SearchField
            id='admin-events-search'
            label='Search events'
            placeholder='Search name, slug, or location…'
            value={search}
            onChange={value => update({ q: value }, URL_SYNC_DELAY_MS)}
            className='flex-1'
          />
          <Segmented label='Filter by club' options={clubOptions} value={clubFilter} onChange={club => update({ club })} className='shrink-0' />
          <Segmented label='Filter by status' options={statusOptions} value={statusFilter} onChange={status => update({ status })} className='shrink-0' />
        </div>

        {filtered.length === 0 ? (
          <EmptyState>
            {isNarrowed ? 'No events match your search.' : 'No events yet. Create your first event.'}
          </EmptyState>
        ) : (
          <div className={LIST_SURFACE}>
            {current.items.map(event => {
              const isExpanded = expandedId === event.id
              const isPast = event.eventDate ? new Date(event.eventDate) < new Date() : false
              const toggleExpanded = () => setExpandedId(isExpanded ? null : event.id)
              const expandButton = (
                <button
                  type='button'
                  onClick={toggleExpanded}
                  aria-expanded={isExpanded}
                  aria-label={isExpanded ? `Hide registrations for ${event.name}` : `Show registrations for ${event.name}`}
                  className={ICON_BUTTON}
                >
                  {isExpanded ? <ChevronUp size={14} aria-hidden='true' /> : <ChevronDown size={14} aria-hidden='true' />}
                </button>
              )
              const rowActions = (
                <>
                  <Link href={`/admin/events/${event.id}/edit`} title='Edit event' aria-label={`Edit ${event.name}`} className={ICON_BUTTON}>
                    <Pencil size={14} aria-hidden='true' />
                  </Link>
                  <CopyLinkButton slug={event.slug} />
                  <button
                    type='button'
                    onClick={() => setDeleteTarget(event)}
                    title='Delete event'
                    aria-label={`Delete ${event.name}`}
                    className={clsx(ICON_BUTTON, 'hover:bg-red-500/15 hover:text-red-400')}
                  >
                    <Trash2 size={14} aria-hidden='true' />
                  </button>
                </>
              )

              return (
                // No overflow-hidden on the rows or the list: the badge tooltips
                // inside an expanded event must be able to escape the row.
                <div key={event.id} className='first:rounded-t-lg last:rounded-b-lg'>
                  {/* Main row */}
                  <div className={clsx('flex items-center gap-3 px-3 py-2.5 sm:px-4', ROW_HOVER, isExpanded && 'bg-white/3')}>

                    {/* Banner — posters are 3:4 and carry the run's name and date,
                        so it is sized to be read, not just recognised. */}
                    <div className='w-16 sm:w-24 aspect-3/4 shrink-0 self-start rounded-md overflow-hidden bg-white/5 border border-white/10'>
                      {event.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={event.thumbUrl} alt='' className='w-full h-full object-cover' loading='lazy' />
                      ) : (
                        <div className='w-full h-full flex items-center justify-center text-white/25'>
                          <ImageOff size={18} aria-hidden='true' />
                        </div>
                      )}
                    </div>

                    {/* Core info */}
                    <div className='flex-1 min-w-0'>
                      <div className='flex items-center gap-x-2 gap-y-1 flex-wrap'>
                        <p className='text-white font-medium text-sm line-clamp-1'>{event.name}</p>
                        <span className='inline-flex shrink-0 items-center gap-1.5 text-xs text-white/60'>
                          <span className={clsx('size-1.5 rounded-full', STATUS_DOT[event.status])} aria-hidden='true' />
                          {isPast && event.status === 'PUBLISHED' ? 'Completed' : STATUS_LABEL[event.status]}
                        </span>
                        {event.slay && <SlayBadge className='shrink-0' />}
                        {event.inviteOnly && (
                          <span
                            title='Invite-only: registering is a free application you approve under this event’s registrations.'
                            className={clsx(TAG, 'border-stride-yellow-accent/30 text-stride-yellow-accent')}
                          >
                            <Star size={9} className='fill-stride-yellow-accent' aria-hidden='true' />
                            Invite only
                          </span>
                        )}
                        {event.registrationsClosed && !isPast && (
                          <span
                            title='Registrations are closed. The event page reads “Event is full” and no new sign-ups or applications are accepted. Existing ones are unaffected.'
                            className={clsx(TAG, 'border-red-400/30 text-red-300')}
                          >
                            <PauseCircle size={9} aria-hidden='true' />
                            Closed
                          </span>
                        )}
                        {event.appliedCount > 0 && (
                          <span
                            title='Applications waiting on a decision. Expand this event to approve or reject them.'
                            className={clsx(TAG, 'border-amber-400/30 text-amber-300')}
                          >
                            <span className='font-mono tabular-nums'>{event.appliedCount}</span> awaiting
                          </span>
                        )}
                        {event.spotsMismatch && (
                          <span
                            title='Package spots don’t add up to capacity. Registration still works, but you’ll need to fix this before you can save the event again.'
                            className={clsx(TAG, 'border-amber-400/30 text-amber-300')}
                          >
                            <TriangleAlert size={9} aria-hidden='true' />
                            Spots
                          </span>
                        )}
                      </div>
                      {event.subtitle && (
                        <p className='text-white/40 text-xs mt-0.5 line-clamp-1'>{event.subtitle}</p>
                      )}

                      {/* Meta line */}
                      <div className='flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1'>
                        {event.eventDate && (
                          <span className='flex items-center gap-1 text-white/45 text-xs font-mono tabular-nums'>
                            <Calendar size={11} className='shrink-0' aria-hidden='true' />
                            {fmtDate(event.eventDate)}{fmtTime(event.eventDate) ? ` · ${fmtTime(event.eventDate)}` : ''}
                          </span>
                        )}
                        {/* shrink-0 on the pin, truncate on the text — not on the
                            flex container. With `truncate` on the container the
                            icon was a shrinkable flex item, so a long location
                            ("Atal Bihari Vajpayee Stadium, HSR Layout") squeezed it
                            to zero width and the pin vanished on exactly the rows
                            that needed it most. Ellipsis needs the text node too. */}
                        {event.location && (
                          <span className='flex items-center gap-1 text-white/45 text-xs min-w-0 max-w-45'>
                            <MapPin size={11} className='shrink-0' aria-hidden='true' />
                            <span className='truncate'>{event.location}</span>
                          </span>
                        )}
                        <span className={clsx('text-xs', event.isFree ? 'text-emerald-400' : 'text-white/45')}>
                          {event.priceLabel}
                        </span>
                      </div>
                    </div>

                    {/* Registrations — only once the row is wide enough. From md the
                        sidebar takes 240px, so a 768px tablet gets the stacked layout. */}
                    <div className='hidden lg:flex w-36 flex-col gap-1 shrink-0'>
                      <CapacityBar confirmed={event.confirmedCount} capacity={event.capacity} />
                      <CheckedInCount count={event.checkedInCount} />
                    </div>

                    {/* Desktop actions */}
                    <div className='hidden lg:flex items-center gap-0.5 shrink-0'>
                      {rowActions}
                      {expandButton}
                    </div>

                    {/* Narrow: chevron only */}
                    <div className='lg:hidden shrink-0'>{expandButton}</div>
                  </div>

                  {/* Narrow: capacity + actions strip */}
                  <div className='lg:hidden flex items-center gap-2 pl-3 pr-1 pb-1 sm:pl-4 sm:pr-2'>
                    <div className='flex flex-wrap items-center gap-x-3 gap-y-1 flex-1'>
                      <CapacityBar confirmed={event.confirmedCount} capacity={event.capacity} />
                      <CheckedInCount count={event.checkedInCount} />
                    </div>
                    <div className='flex items-center shrink-0'>{rowActions}</div>
                  </div>

                  {/* Expanded: registrations first — what an admin opens a row for —
                      then the event's own details */}
                  {isExpanded && (registrations[event.id] ? (
                    <div className='border-t border-white/10'>
                      <EventRegistrationsPanel event={registrations[event.id]} />
                    </div>
                  ) : (
                    <RegistrationsSkeleton />
                  ))}
                  {isExpanded && (
                    <div className='border-t border-white/10 px-4 py-4 bg-white/2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 text-xs'>
                      <Detail label='Slug'>
                        <p className='text-white/75 font-mono break-all'>{event.slug}</p>
                      </Detail>
                      {event.eventDate && (
                        <Detail label='Date & time'>
                          <p className='text-white/75'>{fmtDate(event.eventDate)}{fmtTime(event.eventDate) ? `, ${fmtTime(event.eventDate)}` : ''}</p>
                          {event.endDate && <p className='text-white/40 mt-0.5'>Ends {fmtTime(event.endDate)}</p>}
                        </Detail>
                      )}
                      {event.location && (
                        <Detail label='Location'>
                          <p className='text-white/75'>{event.location}</p>
                        </Detail>
                      )}
                      <Detail label='Shareable link'>
                        <p className='text-white/60 font-mono break-all'>{SITE_URL}/events/{event.slug}/</p>
                      </Detail>
                      {/* Attribution. Events created before these columns existed
                          carry NULL — an em dash, never a guessed actor. */}
                      <Detail label='Created by'>
                        <p className='text-white/75'>{event.createdBy ?? '—'}</p>
                        <p className='text-white/40 mt-0.5 font-mono tabular-nums'>{fmtDateTime(event.createdAt)}</p>
                      </Detail>
                      <Detail label='Last modified by'>
                        <p className='text-white/75'>{event.updatedBy ?? '—'}</p>
                        <p className='text-white/40 mt-0.5 font-mono tabular-nums'>{fmtDateTime(event.updatedAt)}</p>
                      </Detail>
                      <div className='sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2 pt-1'>
                        <Link
                          href={`/admin/events/${event.id}/edit`}
                          className='inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 px-3 rounded-md border border-white/15 text-white/80 text-xs font-medium hover:border-white/30 hover:text-white transition-colors'
                        >
                          <Pencil size={12} aria-hidden='true' /> Edit event
                        </Link>
                        <a
                          href={`/events/${event.slug}`}
                          target='_blank'
                          rel='noopener noreferrer'
                          className='inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 px-3 rounded-md border border-white/15 text-white/80 text-xs font-medium hover:border-white/30 hover:text-white transition-colors'
                        >
                          <ExternalLink size={12} aria-hidden='true' /> View public page
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <Pager
          label='Event list pages'
          page={current.page}
          totalPages={current.totalPages}
          start={current.start}
          shown={current.items.length}
          total={filtered.length}
          onPage={goToPage}
        />
      </div>
    </>
  )
}
