'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ChevronDown, ChevronUp, CheckCircle, Download, Loader2, Phone, AlertCircle, MapPin,
  Cake, UserRound, Mail, CalendarPlus, Ticket, Check, X, ClipboardList, Tag,
  Mars, Venus, TicketPercent, Gauge, Banknote, UsersRound,
} from 'lucide-react'
import { approveRegistrationsAction, rejectRegistrationsAction, revokeApprovalsAction } from '@/lib/actions/admin'
import type { EventWithAttendees, Attendee } from '@/types/admin-registrations'
import type { AdditionalField, CustomResponses } from '@/types/event'
import { RunnerTagBadge } from '@/components/ui/runner-tag-badge'
import { TierBadge } from '@/components/ui/tier-badge'
import { Avatar, Fact, GENDER_LABEL, telHref, mailtoHref } from '@/components/admin/user-facts'
import { getMilestone } from '@/lib/milestones'
import { formatDateNumericIST, formatTimeIST, formatDateTimeIST } from '@/lib/utils/ist'
import { priceLabel as priceOf } from '@/lib/utils/money'
import { toCsv, downloadCsv, safeFilenamePart, csvTimestamp, CSV_EMPTY } from '@/lib/utils/csv'
import { AttendeeFilterBar } from '@/components/admin/attendee-filter-bar'
import { PaidBadge, RunRecencyBadge, ShowUpBadge } from '@/components/admin/user-signals'
import { BlacklistBadge } from '@/components/admin/blacklist-badge'
import { ICON_BUTTON, ROW_HOVER } from '@/components/admin/admin-ui'
import { showUpPercent } from '@/lib/admin/user-stats'
import {
  DEFAULT_SORT, EMPTY_FILTERS, answerText, couponKey, filterAttendees, showUpStats, sortAttendees,
  type AttendeeFilters, type SortKey,
} from '@/lib/admin/attendee-filters'

const STATUS_PILL: Record<string, string> = {
  CONFIRMED: 'bg-green-500/15 text-green-400',
  PENDING:   'bg-yellow-500/15 text-yellow-400',
  CANCELLED: 'bg-red-500/15 text-red-400',
  // Invite-only. Without these two the pill renders unstyled.
  APPLIED:   'bg-amber-400/15 text-amber-300',
  REJECTED:  'bg-white/8 text-white/40',
  AWAITING_PAYMENT: 'bg-sky-400/15 text-sky-300',
}

/** Display text where the raw status would read badly. */
const STATUS_TEXT: Record<string, string> = { AWAITING_PAYMENT: 'AWAITING PAYMENT' }

/** Only an application awaiting a decision can be approved or rejected. */
const DECIDABLE_STATUS = 'APPLIED'

/**
 * One runner's answer to one custom question, or null when unanswered.
 *
 * Blank, whitespace-only and missing all read as unanswered — a question the
 * runner skipped and one they answered with a space are the same thing to an
 * admin scanning the list.
 */
function rawAnswer(responses: CustomResponses, field: AdditionalField): string | null {
  const raw = responses[field.id]
  if (raw === undefined || raw === null) return null
  const text = String(raw).trim()
  return text.length > 0 ? text : null
}

/** The same answer as a display string, for the expanded attendee card. */
function answerFor(responses: CustomResponses, field: AdditionalField): string {
  return rawAnswer(responses, field) ?? CSV_EMPTY
}

/**
 * Makes a `link` answer clickable, but only when it is a real http(s) URL.
 * The register route validates these with `new URL()`, which accepts
 * `javascript:` — so the scheme is re-checked here rather than trusted.
 */
function linkHref(raw: string | number | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined
  try {
    const url = new URL(raw.trim())
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : undefined
  } catch { return undefined }
}

function fmtDate(d: string | null) {
  return d ? formatDateNumericIST(d) : '—'
}

function fmtTime(d: string | null) {
  return d ? formatTimeIST(d) : null
}

/** The columns every participants export carries, in order. */
const CSV_BASE_HEADERS = [
  'Name of athlete',
  'Age',
  'Gender',
  'Contact number',
  'Emergency contact number',
  'Email ID',
  'Tier',
  'Runner tag',
  'Username',
  'Runs completed',
  'Role',
  'Status',
  'Checked in',
  'Checked in at',
  'Registered at',
  'Packages',
  'Amount due',
  'Coupon code',
  'Coupon %',
  'Discount',
  'Location',
] as const

/**
 * Export columns for one event: the fixed set above, then one column per custom
 * question in the order the admin authored them.
 *
 * The questions have to come from the event rather than from any one attendee's
 * answers: a runner who skipped an optional question has no key for it, so
 * deriving columns from responses would drop a question whose first few
 * respondents all left it blank, and would order columns by JSON key rather
 * than by the form. An unlabelled question still gets a named column so the
 * sheet never carries a header-less column of answers.
 */
function csvHeadersFor(fields: AdditionalField[]): string[] {
  return [
    ...CSV_BASE_HEADERS,
    ...fields.map((f, i) => f.label.trim() || `Question ${i + 1}`),
  ]
}

/**
 * One CSV row per attendee. Every blank lands as NULL via `toCsv`, so an admin
 * reading the sheet can tell "not provided" apart from "we lost it".
 *
 * `fields` must be the same array `csvHeadersFor` was given, so the answers line
 * up under their questions.
 */
function attendeeCsvRow(a: Attendee, fields: AdditionalField[]): (string | number | null)[] {
  return [
    a.full_name,
    a.age,
    a.gender ? GENDER_LABEL[a.gender] ?? a.gender : null,
    a.contact_number,
    a.emergency_contact_number,
    a.email,
    getMilestone(a.runs_completed).label,
    a.runner_tag,
    a.username,
    a.runs_completed,
    a.role,
    a.status,
    a.checked_in_at ? 'Yes' : 'No',
    a.checked_in_at ? formatDateTimeIST(a.checked_in_at) : null,
    formatDateTimeIST(a.registered_at),
    a.packages.map(p => p.name).join(' + '),
    a.amount_due_paise != null ? priceOf(a.amount_due_paise) : null,
    // null rather than a string when there is no coupon: `cell()` writes its own
    // unquoted NULL, so a blank here matches every other blank in the sheet.
    a.coupon_code,
    a.coupon_percent,
    a.discount_paise != null ? priceOf(a.discount_paise) : null,
    a.location,
    ...fields.map(f => rawAnswer(a.custom_responses, f)),
  ]
}

/**
 * The four numbers an admin working through an invite-only run needs side by
 * side. Applications are unlimited but approvals are capped at capacity, so
 * "how many applied" and "how many seats are left to give" are different
 * questions — the header's confirmed/capacity bar answers neither on its own.
 *
 * Invite-only only: on an ordinary event applying and being confirmed are the
 * same act, so three of these four tiles would repeat each other.
 */
function ApplicationStats({ event }: { event: EventWithAttendees }) {
  const remaining = event.capacity != null
    ? Math.max(0, event.capacity - event.confirmed_count - event.awaiting_payment_count)
    : null

  const tiles: { label: string; value: string | number; hint: string; tone: string }[] = [
    {
      label: 'Total registrations',
      // Every row on the event, whatever its status — including applications
      // that were turned down. The three tiles beside it are the breakdown.
      value: event.total_registrations,
      hint: `Every application received: ${event.confirmed_count} accepted, ${event.awaiting_payment_count} awaiting payment, ${event.applied_count} awaiting review, ${event.rejected_count} rejected.`,
      tone: 'text-white',
    },
    {
      label: 'Max capacity',
      value: event.capacity ?? 'Unlimited',
      hint: event.capacity == null
        ? 'No capacity set — approvals are not capped.'
        : `${remaining} spot${remaining === 1 ? '' : 's'} left to give out.`,
      tone: 'text-white',
    },
    {
      label: 'Accepted',
      value: event.confirmed_count,
      hint: 'Approved applications. These runners are confirmed and have their ticket.',
      tone: 'text-green-400',
    },
    {
      label: 'To review',
      value: event.applied_count,
      hint: 'Applications still awaiting your decision.',
      tone: event.applied_count > 0 ? 'text-amber-300' : 'text-white/40',
    },
  ]

  return (
    <div className='grid grid-cols-2 gap-px border-b border-white/10 bg-white/10 sm:grid-cols-4'>
      {tiles.map(tile => (
        <div key={tile.label} title={tile.hint} className='bg-stride-purple-primary px-4 py-3'>
          <p className='text-white/45 text-[11px] leading-tight'>{tile.label}</p>
          <p className={`text-lg font-semibold tabular-nums font-mono mt-0.5 ${tile.tone}`}>{tile.value}</p>
        </div>
      ))}
    </div>
  )
}

/**
 * Confirmed registrations per coupon code, most-used first. Codes are compared
 * case-insensitively so "early10" and "EARLY10" count as one coupon.
 */
function countCouponUses(confirmed: Attendee[]): [code: string, uses: number][] {
  const uses = new Map<string, number>()
  for (const { coupon_code } of confirmed) {
    if (!coupon_code) continue
    const code = coupon_code.trim().toUpperCase()
    uses.set(code, (uses.get(code) ?? 0) + 1)
  }
  return [...uses].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
}

/**
 * Headline numbers for the confirmed field: the men / women split, and — only
 * once someone has actually used one — how many confirmed registrations applied
 * each coupon. Confirmed only, so pending carts and rejected applications don't
 * inflate a start list.
 */
function ConfirmedBreakdown({ attendees, filters, onFilter }: {
  attendees: Attendee[]
  filters: AttendeeFilters
  /** Clicking a tile toggles the matching filter, so a count leads to its people. */
  onFilter: (patch: Partial<AttendeeFilters>) => void
}) {
  const confirmed = attendees.filter(a => a.status === 'CONFIRMED')
  if (confirmed.length === 0) return null

  const men = confirmed.filter(a => a.gender === 'MALE').length
  const women = confirmed.filter(a => a.gender === 'FEMALE').length

  const genderTile = (gender: string) => ({
    active: filters.gender === gender && filters.status === 'CONFIRMED',
    apply: () => onFilter(filters.gender === gender && filters.status === 'CONFIRMED'
      ? { gender: '' }
      : { gender, status: 'CONFIRMED' }),
  })
  const tiles = [
    { key: 'men', label: 'Men', value: men, Icon: Mars, tone: 'text-sky-400', hint: 'Confirmed registrations from runners whose profile says male. Click to list them.', ...genderTile('MALE') },
    { key: 'women', label: 'Women', value: women, Icon: Venus, tone: 'text-pink-400', hint: 'Confirmed registrations from runners whose profile says female. Click to list them.', ...genderTile('FEMALE') },
    ...countCouponUses(confirmed).map(([code, uses]) => ({
      key: `coupon-${code}`,
      label: code,
      value: uses,
      Icon: TicketPercent,
      tone: 'text-stride-yellow-accent',
      hint: `Confirmed registrations that applied coupon ${code}. Click to list them.`,
      active: filters.coupon === code && filters.status === 'CONFIRMED',
      apply: () => onFilter(filters.coupon === code && filters.status === 'CONFIRMED'
        ? { coupon: '' }
        : { coupon: code, status: 'CONFIRMED' }),
    })),
  ]

  return (
    <div className='flex flex-wrap gap-2 px-4 py-3 border-b border-white/10'>
      {tiles.map(({ key, label, value, Icon, tone, hint, active, apply }) => (
        <button
          type='button'
          key={key}
          title={hint}
          onClick={apply}
          aria-pressed={active}
          className={`flex items-center gap-2 min-w-0 min-h-11 sm:min-h-9 border rounded-md px-3 py-1.5 transition-colors ${
            active
              ? 'bg-white/8 border-white/35'
              : 'bg-white/3 border-white/10 hover:border-white/25'
          }`}
        >
          <Icon size={16} className={`${tone} shrink-0`} aria-hidden='true' />
          <span className={`text-sm font-semibold tabular-nums font-mono ${tone}`}>{value}</span>
          <span className='text-white/40 text-[11px] line-clamp-1 break-all'>{label}</span>
        </button>
      ))}
    </div>
  )
}


/** The only status that goes into the participants CSV. */
const EXPORT_STATUS = 'CONFIRMED'

/**
 * One event's registrations, shown when its row is expanded on the Events tab:
 * participant search, package filter, CSV export and — on invite-only events —
 * bulk approve / reject.
 *
 * Mounted only while its event is expanded, so search, selection and the open
 * participant all reset when the admin moves to another event. The approval
 * budget is per event, so a selection spanning two of them could not be
 * capacity-capped correctly.
 */
export function EventRegistrationsPanel({ event }: { event: EventWithAttendees }) {
  const router = useRouter()
  const [filters, setFilters] = useState<AttendeeFilters>(EMPTY_FILTERS)
  const [sort, setSort] = useState<SortKey>(DEFAULT_SORT)
  /** Registration id of the attendee whose full details are open, if any. */
  const [expandedAttendeeId, setExpandedAttendeeId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [decisionPending, setDecisionPending] = useState<'approve' | 'reject' | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  /** The participant list can be folded away to reach the event details below it. */
  const [listOpen, setListOpen] = useState(true)

  async function revoke(registrationId: string) {
    setRevokingId(registrationId)
    try {
      const result = await revokeApprovalsAction(event.id, [registrationId])
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      if (result.decided.length === 0) {
        toast.error('Nothing to revoke. They may have just paid.')
        return
      }
      toast.success('Approval revoked. The runner is back in review and the seat is free.')
      router.refresh()
    } catch {
      toast.error('Could not revoke that approval. Please try again.')
    } finally {
      setRevokingId(null)
    }
  }

  // One rule for the whole panel: search and filters narrow what is listed,
  // what "select all" covers, and what the CSV contains. Anything else lets an
  // admin act on rows they can't see. Sorting also orders the CSV.
  const visibleAttendees = useMemo(
    () => sortAttendees(filterAttendees(event.attendees, filters, event.custom_fields), sort, event.custom_fields),
    [event.attendees, event.custom_fields, filters, sort],
  )
  /** When sorted by a question, each row shows its answer so the grouping is visible. */
  const sortField = event.custom_fields.find(f => sort === `field:${f.id}`) ?? null

  const narrowed = visibleAttendees.length !== event.attendees.length
  // Only confirmed runners are exported — the sheet is the start list, and
  // pending, cancelled and rejected rows had to be filtered out by hand.
  const exportable = visibleAttendees.filter(a => a.status === EXPORT_STATUS)

  // Applications this admin can act on. Confirmed, cancelled and
  // already-rejected rows are deliberately not selectable — un-approving would
  // strand a sent ticket and a wallet pass.
  const decidableIds = visibleAttendees
    .filter(a => a.status === DECIDABLE_STATUS)
    .map(a => a.registration_id)
  const selectedHere = decidableIds.filter(id => selectedIds.has(id)).length
  const allDecidableSelected = decidableIds.length > 0 && selectedHere === decidableIds.length
  const someDecidableSelected = selectedHere > 0

  /**
   * Narrowing the list drops the selection. `decide()` acts on whatever is
   * selected, so leaving a filtered-out applicant checked would approve someone
   * the admin can no longer see.
   */
  function changeFilters(next: AttendeeFilters) {
    setFilters(next)
    setSelectedIds(new Set())
  }

  function toggleSelected(registrationId: string) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(registrationId)) next.delete(registrationId)
      else next.add(registrationId)
      return next
    })
  }

  async function decide(action: 'approve' | 'reject') {
    const ids = [...selectedIds]
    if (ids.length === 0) return

    setDecisionPending(action)
    try {
      const result = action === 'approve'
        ? await approveRegistrationsAction(event.id, ids)
        : await rejectRegistrationsAction(event.id, ids)

      if (!result.ok) {
        toast.error(result.error)
        return
      }

      const { decided, alreadyDecided, skippedCapacity, capacity, confirmedAfter } = result
      const noun = decided.length === 1 ? 'applicant' : 'applicants'

      if (decided.length === 0) {
        toast.error(
          skippedCapacity.length > 0
            ? `Nothing approved — the event is full${capacity != null ? ` (${confirmedAfter}/${capacity})` : ''}.`
            : 'Nothing to decide — those applications were already handled.',
        )
        return
      }

      // Only the clauses that actually happened, so a clean run reads as one
      // short sentence rather than a report with three empty columns.
      const notes = [
        skippedCapacity.length > 0
          ? `${skippedCapacity.length} skipped — the event is full${capacity != null ? ` (${confirmedAfter}/${capacity})` : ''}.`
          : null,
        alreadyDecided.length > 0
          ? `${alreadyDecided.length} had already been decided by someone else.`
          : null,
        action === 'approve' && result.awaitingPayment.length > 0
          ? `${result.awaitingPayment.length} must pay to confirm. Payment emails are on their way.`
          : action === 'approve' ? 'Selection emails are on their way.' : 'Rejection emails are on their way.',
      ].filter(Boolean).join(' ')

      const total = decided.length + skippedCapacity.length
      const headline = action === 'approve'
        ? (skippedCapacity.length > 0
            ? `Approved ${decided.length} of ${total}.`
            : `Approved ${decided.length} ${noun}.`)
        : `Rejected ${decided.length} ${noun}.`

      toast.success(headline, notes ? { description: notes } : undefined)
      setSelectedIds(new Set())
      // The rows come from a server component, so the new statuses only appear
      // after the route re-renders with the caches the action just purged.
      router.refresh()
    } catch {
      toast.error(`Could not ${action} those applications. Please try again.`)
    } finally {
      setDecisionPending(null)
    }
  }

  /**
   * Exports the confirmed runners among the rows on screen, so a search or
   * package filter narrows the CSV the same way it narrows the list.
   */
  async function exportConfirmed() {
    if (exportable.length === 0) {
      toast.error('Nothing to export — no confirmed participants in this list.')
      return
    }

    setExporting(true)
    try {
      // Yield once so the spinner actually paints before the main thread goes
      // into building rows and encoding a Blob for a few hundred attendees.
      await new Promise(resolve => setTimeout(resolve, 0))

      // The event's own questions, so a run with custom fields exports them and
      // a run without them produces exactly the columns it always did.
      const fields = event.custom_fields
      const csv = toCsv(csvHeadersFor(fields), exportable.map(a => attendeeCsvRow(a, fields)))
      const filename = `Participants - ${safeFilenamePart(event.name)} - as of ${csvTimestamp()}.csv`
      downloadCsv(filename, csv)

      toast.success(`Downloaded ${exportable.length} confirmed participant${exportable.length === 1 ? '' : 's'}`, {
        description: filename,
      })
    } catch {
      toast.error('Could not generate the CSV. Please try again.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div>
      <ConfirmedBreakdown
        attendees={event.attendees}
        filters={filters}
        // A tile leads to its people, so it also opens a folded list.
        onFilter={patch => { changeFilters({ ...filters, ...patch }); setListOpen(true) }}
      />
      {event.invite_only && <ApplicationStats event={event} />}

      {/* Collapsing the list leaves the headline numbers above and the event's
          own details below in one view, without scrolling past every runner. */}
      <button
        type='button'
        onClick={() => setListOpen(o => !o)}
        aria-expanded={listOpen}
        aria-controls={`participants-${event.id}`}
        className={`flex w-full min-h-11 items-center gap-2 px-4 py-2 text-left ${ROW_HOVER} focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stride-yellow-accent/40`}
      >
        <UsersRound size={14} className='text-white/45 shrink-0' aria-hidden='true' />
        <span className='text-sm font-medium text-white'>Participants</span>
        <span className='text-xs font-mono tabular-nums text-white/45'>{event.attendees.length}</span>
        <span className='ml-auto flex items-center gap-1.5 text-xs text-white/55'>
          {listOpen ? 'Hide list' : 'Show list'}
          {listOpen ? <ChevronUp size={14} aria-hidden='true' /> : <ChevronDown size={14} aria-hidden='true' />}
        </span>
      </button>

      {listOpen && (
        <div id={`participants-${event.id}`} className='border-t border-white/10'>
          {event.attendees.length > 0 && (
            <AttendeeFilterBar
              eventId={event.id}
              attendees={event.attendees}
              fields={event.custom_fields}
              packageNames={event.package_names}
              filters={filters}
              sort={sort}
              onFiltersChange={changeFilters}
              onSortChange={setSort}
            />
          )}

          {/* Export toolbar */}
          <div className='flex items-center gap-3 px-4 py-3 border-b border-white/10'>
            <div className='min-w-0'>
              <p className='text-white/50 text-xs'>
                {narrowed
                  ? `Showing ${visibleAttendees.length} of ${event.attendees.length} participants`
                  : `${event.attendees.length} participant${event.attendees.length === 1 ? '' : 's'}`}
              </p>
              <p className='text-white/30 text-[11px]'>CSV exports confirmed only ({exportable.length})</p>
            </div>
            <button
              type='button'
              onClick={exportConfirmed}
              disabled={exporting || exportable.length === 0}
              className='ml-auto inline-flex shrink-0 items-center gap-2 min-h-11 sm:min-h-9 px-3 rounded-md bg-stride-yellow-accent text-copy-black text-xs font-semibold hover:bg-stride-yellow-accent/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors'
            >
              {exporting
                ? <Loader2 size={14} className='animate-spin' aria-hidden='true' />
                : <Download size={14} aria-hidden='true' />}
              {exporting ? 'Preparing…' : 'Download CSV'}
            </button>
          </div>

          {/* Application review bar. Only appears while there is something
              decidable, so an ordinary paid event's attendee list is untouched. */}
          {decidableIds.length > 0 && (
            <div className='flex flex-wrap items-center gap-3 px-4 py-2 border-b border-white/10 bg-amber-400/5'>
              <label className='flex items-center gap-2 cursor-pointer select-none min-h-11'>
                <input
                  type='checkbox'
                  checked={allDecidableSelected}
                  ref={el => { if (el) el.indeterminate = someDecidableSelected && !allDecidableSelected }}
                  onChange={() => setSelectedIds(new Set(allDecidableSelected ? [] : decidableIds))}
                  className='accent-stride-yellow-accent w-4 h-4 shrink-0'
                />
                <span className='text-white/60 text-xs'>
                  Select all {decidableIds.length} awaiting review
                </span>
              </label>

              {selectedIds.size > 0 && (
                <div className='flex items-center gap-2 ml-auto'>
                  <button
                    type='button'
                    onClick={() => decide('approve')}
                    disabled={decisionPending !== null}
                    className='inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-md bg-green-500/20 border border-green-500/40 text-green-300 text-xs font-semibold hover:bg-green-500/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors'
                  >
                    {decisionPending === 'approve'
                      ? <Loader2 size={13} className='animate-spin' aria-hidden='true' />
                      : <Check size={13} aria-hidden='true' />}
                    Approve ({selectedIds.size})
                  </button>
                  <button
                    type='button'
                    onClick={() => decide('reject')}
                    disabled={decisionPending !== null}
                    className='inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-md bg-white/8 border border-white/20 text-white/70 text-xs font-semibold hover:bg-white/12 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors'
                  >
                    {decisionPending === 'reject'
                      ? <Loader2 size={13} className='animate-spin' aria-hidden='true' />
                      : <X size={13} aria-hidden='true' />}
                    Reject ({selectedIds.size})
                  </button>
                </div>
              )}
            </div>
          )}

          {visibleAttendees.length === 0 ? (
            <p className='text-white/30 text-sm px-4 py-5 text-center'>
              {narrowed ? 'No participants match these filters.' : 'No registrations for this event yet.'}
            </p>
          ) : (
            <div className='divide-y divide-white/10'>
                {visibleAttendees.map(a => {
                  const tier = getMilestone(a.runs_completed)
                  const isOpen = expandedAttendeeId === a.registration_id
                  const contactHref = telHref(a.contact_number)
                  const emergencyHref = telHref(a.emergency_contact_number)
                  // Rendered twice: as a right-hand column from sm up, and as a line
                  // under the name on a phone, where a third column left no room
                  // for the name itself.
                  const statusBlock = (
                    <>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${STATUS_PILL[a.status] ?? 'bg-white/10 text-white/50'}`}>
                        {STATUS_TEXT[a.status] ?? a.status}
                      </span>
                      {a.status === 'AWAITING_PAYMENT' && (
                        <button
                          type='button'
                          onClick={e => { e.stopPropagation(); revoke(a.registration_id) }}
                          disabled={revokingId === a.registration_id}
                          className='sm:block sm:ml-auto sm:mt-1 text-[11px] font-semibold text-red-300 hover:text-red-200 underline underline-offset-2 disabled:opacity-50 min-h-6'
                        >
                          {revokingId === a.registration_id ? 'Revoking…' : 'Revoke'}
                        </button>
                      )}
                      {a.checked_in_at ? (
                        <p className='text-green-400 text-xs sm:mt-1 flex items-center sm:justify-end gap-1'>
                          <CheckCircle size={9} aria-hidden='true' />
                          {fmtTime(a.checked_in_at)}
                        </p>
                      ) : (
                        <p className='text-white/35 text-xs sm:mt-1'>{fmtDate(a.registered_at)}</p>
                      )}
                    </>
                  )

                  return (
                    <div key={a.registration_id}>
                      <div className={`flex items-center gap-3 px-4 py-2.5 ${ROW_HOVER}`}>

                        {/* Selection — only for a row that can
                            actually be decided. A spacer keeps the
                            avatars in one column when some rows in
                            the list are already decided. */}
                        {decidableIds.length > 0 && (
                          a.status === DECIDABLE_STATUS ? (
                            <input
                              type='checkbox'
                              checked={selectedIds.has(a.registration_id)}
                              onChange={() => toggleSelected(a.registration_id)}
                              aria-label={`Select ${a.full_name ?? 'applicant'} for approval or rejection`}
                              className='accent-stride-yellow-accent w-4 h-4 shrink-0 cursor-pointer'
                            />
                          ) : (
                            <span className='w-4 shrink-0' aria-hidden='true' />
                          )
                        )}

                        {/* Avatar */}
                        <Avatar url={a.avatar_url} name={a.full_name} size='sm' />

                        {/* Runner info — name, email, mobile */}
                        <div className='flex-1 min-w-0'>
                          <div className='flex items-center gap-1.5 flex-wrap'>
                            <p className='font-medium text-sm truncate text-white'>
                              {a.full_name ?? '—'}
                            </p>
                            {a.runner_tag && <RunnerTagBadge tag={a.runner_tag} size='xs' />}
                            <PaidBadge paidEvents={a.paid_events} confirmedEvents={a.confirmed_events} />
                            <ShowUpBadge stats={showUpStats(a)} />
                            <RunRecencyBadge daysSinceRun={a.days_since_run} lastRunAt={a.last_run_at} />
                            {a.is_blacklisted && <BlacklistBadge />}
                          </div>
                          <p className='text-white/40 text-xs truncate'>{a.email ?? '—'}</p>
                          {contactHref ? (
                            <a
                              href={contactHref}
                              onClick={e => e.stopPropagation()}
                              className='text-stride-yellow-accent/80 text-xs hover:underline underline-offset-2'
                            >
                              {a.contact_number}
                            </a>
                          ) : (
                            <p className='text-white/20 text-xs'>No contact number</p>
                          )}
                          {(couponKey(a.coupon_code) || sortField) && (
                            <div className='flex flex-wrap items-center gap-1.5 mt-1'>
                              {couponKey(a.coupon_code) && (
                                <span className='inline-flex items-center gap-1 text-[10px] font-bold font-mono px-1.5 py-0.5 rounded-md bg-stride-yellow-accent/15 text-stride-yellow-accent'>
                                  <TicketPercent size={10} aria-hidden='true' />
                                  {couponKey(a.coupon_code)}
                                  {a.coupon_percent != null && <span className='font-normal opacity-80'>· {a.coupon_percent}%</span>}
                                </span>
                              )}
                              {sortField && (
                                <span className='text-[11px] px-1.5 py-0.5 rounded-md bg-white/8 text-white/70 line-clamp-1 break-all'>
                                  {answerText(a, sortField) ?? 'Not answered'}
                                </span>
                              )}
                            </div>
                          )}
                          {a.packages.length > 0 && (
                            <p className='text-stride-yellow-accent/70 text-xs mt-1 line-clamp-1'>
                              {a.packages.map(p => p.name).join(' + ')}
                              {a.amount_due_paise != null && (
                                <span className='text-white/30'> · {priceOf(a.amount_due_paise)}</span>
                              )}
                            </p>
                          )}
                          <div className='sm:hidden mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1'>{statusBlock}</div>
                        </div>

                        {/* Milestone tier — badge always, name where there's room */}
                        <div className='flex items-center gap-1.5 shrink-0'>
                          <TierBadge tier={tier} size='sm' />
                          <span className='hidden lg:line-clamp-1 text-white/50 text-xs font-medium'>
                            {tier.label}
                          </span>
                        </div>

                        {/* Status + check-in — its own column from sm up */}
                        <div className='hidden sm:block shrink-0 text-right'>{statusBlock}</div>

                        {/* Details toggle */}
                        <button
                          type='button'
                          onClick={() => setExpandedAttendeeId(isOpen ? null : a.registration_id)}
                          aria-expanded={isOpen}
                          aria-label={isOpen ? 'Hide participant details' : 'Show participant details'}
                          className={ICON_BUTTON}
                        >
                          {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>

                      {/* Full participant details */}
                      {isOpen && (
                        <div className='px-4 pb-4 pt-1 bg-white/2 border-t border-white/10'>
                          <div className='grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 pt-3'>
                            <Fact
                              icon={<Mail size={12} />}
                              label='Email'
                              value={a.email ?? CSV_EMPTY}
                              href={mailtoHref(a.email)}
                            />
                            <Fact icon={<UserRound size={12} />} label='Username' value={a.username ? `@${a.username}` : CSV_EMPTY} />
                            <Fact icon={<Cake size={12} />} label='Age' value={a.age !== null ? `${a.age} years` : CSV_EMPTY} />
                            <Fact
                              icon={<UserRound size={12} />}
                              label='Gender'
                              value={a.gender ? GENDER_LABEL[a.gender] ?? a.gender : CSV_EMPTY}
                            />
                            <Fact
                              icon={<Phone size={12} />}
                              label='Contact'
                              value={a.contact_number ?? CSV_EMPTY}
                              href={contactHref}
                            />
                            <Fact
                              icon={<AlertCircle size={12} />}
                              label='Emergency contact'
                              value={a.emergency_contact_number ?? CSV_EMPTY}
                              href={emergencyHref}
                            />
                            <Fact icon={<MapPin size={12} />} label='Location' value={a.location ?? CSV_EMPTY} />
                            <Fact
                              icon={<TierBadge tier={tier} size='xs' />}
                              label='Tier'
                              value={`${tier.label} · ${a.runs_completed} runs`}
                            />
                            <Fact
                              icon={<Gauge size={12} />}
                              label='Show-up rate'
                              value={(() => {
                                const percent = showUpPercent(showUpStats(a))
                                const record = `${a.check_ins} of ${a.signups} finished sign-ups`
                                return percent === null ? `NA · ${record}` : `${percent}% · ${record}`
                              })()}
                            />
                            <Fact
                              icon={<Banknote size={12} />}
                              label='Paid user'
                              value={a.paid_user ? `Yes · paid for ${a.paid_events} of ${a.confirmed_events} confirmed events` : 'No paid event yet'}
                            />
                            <Fact
                              icon={<CalendarPlus size={12} />}
                              label='Registered'
                              value={formatDateTimeIST(a.registered_at)}
                            />
                            <Fact
                              icon={<CheckCircle size={12} />}
                              label='Checked in'
                              value={a.checked_in_at ? formatDateTimeIST(a.checked_in_at) : 'Not yet'}
                            />
                            {a.packages.length > 0 && (
                              <Fact
                                icon={<Ticket size={12} />}
                                label='Packages'
                                value={`${a.packages.map(p => p.name).join(' + ')}${
                                  a.amount_due_paise != null ? ` · ${priceOf(a.amount_due_paise)}` : ''
                                }`}
                              />
                            )}
                            {/* Only for the few who redeemed one. The
                                amount above is already discounted, so
                                this says what came off and why. */}
                            {a.coupon_code && (
                              <Fact
                                icon={<Tag size={12} />}
                                label='Coupon'
                                value={`${a.coupon_code}${
                                  a.coupon_percent != null ? ` · ${a.coupon_percent}% off` : ''
                                }${
                                  a.discount_paise != null ? ` · ${priceOf(a.discount_paise)} saved` : ''
                                }`}
                              />
                            )}
                          </div>

                          {/* Answers to the event's custom questions.
                              Driven by the event's field list, not the
                              response object's keys: an optional question
                              the runner skipped still shows, and the order
                              matches the form they filled in rather than
                              JSON key order. */}
                          {event.custom_fields.length > 0 && (
                            <div className='mt-4 pt-3 border-t border-white/8'>
                              <p className='text-white/25 text-[10px] font-bold font-mono uppercase tracking-widest mb-2.5'>
                                Form responses
                              </p>
                              <div className='grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3'>
                                {event.custom_fields.map(field => (
                                  <Fact
                                    key={field.id}
                                    icon={<ClipboardList size={12} />}
                                    label={field.label}
                                    value={answerFor(a.custom_responses, field)}
                                    href={field.type === 'link' ? linkHref(a.custom_responses[field.id]) : undefined}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
