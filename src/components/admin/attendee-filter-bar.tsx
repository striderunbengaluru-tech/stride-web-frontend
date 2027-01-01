'use client'

import { useMemo, useState } from 'react'
import { ArrowUpDown, SlidersHorizontal, X } from 'lucide-react'
import clsx from 'clsx'
import type { AdditionalField } from '@/types/event'
import type { Attendee } from '@/types/admin-registrations'
import { GENDER_LABEL } from '@/components/admin/user-facts'
import { AdminSelect, SearchField, CONTROL_HEIGHT, ICON_BUTTON, type SelectOption } from '@/components/admin/admin-ui'
import { PAID_FILTER, RUN_RECENCY, runRecency, SHOW_UP_BUCKETS, SHOW_UP_NA, SHOW_UP_NA_LABEL, showUpBucket, showUpBucketLabel, type PaidFilter } from '@/lib/admin/user-stats'
import {
  ANY_COUPON, NO_COUPON, UNANSWERED, EMPTY_FILTERS,
  answerText, countActiveFilters, countBy, couponKey, filterableFields, showUpStats,
  type AttendeeFilters, type SortKey,
} from '@/lib/admin/attendee-filters'

const STATUS_LABEL: Record<string, string> = {
  CONFIRMED: 'Confirmed',
  APPLIED: 'Awaiting review',
  AWAITING_PAYMENT: 'Awaiting payment',
  PENDING: 'Pending payment',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
}

type Option = SelectOption

/** "Label (n)" — counts are over every registration, so they don't shift as filters change. */
function withCount(label: string, count: number | undefined): string {
  return `${label} (${count ?? 0})`
}

function useFilterOptions(attendees: Attendee[], fields: AdditionalField[]) {
  return useMemo(() => {
    const statusCounts = countBy(attendees, a => a.status)
    const genderCounts = countBy(attendees, a => a.gender ?? UNANSWERED)
    const couponCounts = countBy(attendees, a => couponKey(a.coupon_code))
    const checkedIn = attendees.filter(a => a.checked_in_at).length
    const usedCoupons = [...couponCounts].filter(([code]) => code !== null) as [string, number][]

    const status: Option[] = [...statusCounts]
      .map(([s, n]) => ({ value: s, label: withCount(STATUS_LABEL[s] ?? s, n) }))
    const gender: Option[] = [...genderCounts]
      .map(([g, n]) => ({ value: g, label: withCount(g === UNANSWERED ? 'Not set' : GENDER_LABEL[g] ?? g, n) }))
      .sort((a, b) => (a.value === UNANSWERED ? 1 : 0) - (b.value === UNANSWERED ? 1 : 0))
    const coupon: Option[] = usedCoupons.length === 0 ? [] : [
      { value: ANY_COUPON, label: withCount('Any coupon', attendees.length - (couponCounts.get(null) ?? 0)) },
      { value: NO_COUPON, label: withCount('No coupon', couponCounts.get(null)) },
      ...usedCoupons.sort(([, x], [, y]) => y - x).map(([code, n]) => ({ value: code, label: withCount(code, n) })),
    ]
    const checkIn: Option[] = checkedIn === 0 ? [] : [
      { value: 'in', label: withCount('Checked in', checkedIn) },
      { value: 'out', label: withCount('Not checked in', attendees.length - checkedIn) },
    ]
    // Every band is listed, even an empty one, so the scale reads the same on
    // every event; NA only when someone is actually unrated.
    const showUpCounts = countBy(attendees, a => showUpBucket(showUpStats(a)))
    const showUp: Option[] = [
      ...SHOW_UP_BUCKETS.map(b => ({ value: b.key as string, label: withCount(b.label, showUpCounts.get(b.key)) })),
      ...(showUpCounts.get(SHOW_UP_NA) ? [{ value: SHOW_UP_NA, label: withCount(SHOW_UP_NA_LABEL, showUpCounts.get(SHOW_UP_NA)) }] : []),
    ]
    const paidCount = attendees.filter(a => a.paid_user).length
    const paid: Option[] = [
      { value: PAID_FILTER.PAID, label: withCount('Paid users', paidCount) },
      { value: PAID_FILTER.NEVER, label: withCount('Never paid', attendees.length - paidCount) },
    ]
    // Every band is listed, even an empty one, like the show-up scale above.
    const recencyCounts = countBy(attendees, a => runRecency(a.days_since_run).key)
    const recency: Option[] = RUN_RECENCY.map(band => ({
      value: band.key as string,
      label: withCount(`${band.emoji} ${band.short}`, recencyCounts.get(band.key)),
    }))
    const packages = new Map<string, number>()
    for (const a of attendees) for (const { name } of a.packages) packages.set(name, (packages.get(name) ?? 0) + 1)

    const questions = filterableFields(fields).map(field => {
      const counts = countBy(attendees, a => answerText(a, field) ?? UNANSWERED)
      const options: Option[] = (field.options ?? []).map(o => ({ value: o, label: withCount(o, counts.get(o)) }))
      // Answers to an option the admin has since renamed or removed still need a way in.
      for (const [answer, n] of counts) {
        if (answer !== UNANSWERED && !field.options?.includes(answer)) {
          options.push({ value: answer, label: withCount(`${answer} (old option)`, n) })
        }
      }
      if (counts.get(UNANSWERED)) options.push({ value: UNANSWERED, label: withCount('Not answered', counts.get(UNANSWERED)) })
      return { field, options }
    })

    return { status, gender, coupon, checkIn, showUp, paid, recency, packages, questions }
  }, [attendees, fields])
}

function sortOptions(fields: AdditionalField[]): Option[] {
  return [
    { value: 'registered-desc', label: 'Newest registered' },
    { value: 'registered-asc', label: 'Oldest registered' },
    { value: 'name-asc', label: 'Name A → Z' },
    { value: 'name-desc', label: 'Name Z → A' },
    { value: 'runs-desc', label: 'Most runs completed' },
    { value: 'runs-asc', label: 'Fewest runs completed' },
    { value: 'age-asc', label: 'Youngest first' },
    { value: 'age-desc', label: 'Oldest first' },
    { value: 'showup-desc', label: 'Highest show-up rate' },
    { value: 'showup-asc', label: 'Lowest show-up rate' },
    ...fields.map((f, i) => ({ value: `field:${f.id}`, label: `By answer: ${f.label.trim() || `Question ${i + 1}`}` })),
  ]
}

/**
 * Search, sort and filters for one event's participants. Controlled: the panel
 * owns the state so it can clear the approval selection whenever the visible
 * set changes.
 */
export function AttendeeFilterBar({ eventId, attendees, fields, packageNames, filters, sort, onFiltersChange, onSortChange }: {
  eventId: string
  attendees: Attendee[]
  fields: AdditionalField[]
  packageNames: string[]
  filters: AttendeeFilters
  sort: SortKey
  onFiltersChange: (next: AttendeeFilters) => void
  onSortChange: (next: SortKey) => void
}) {
  // Closed until asked for: the list is what an admin opens an event to see.
  // Active filters stay visible as chips below, so nothing is hidden silently.
  const [open, setOpen] = useState(false)
  const options = useFilterOptions(attendees, fields)
  const activeCount = countActiveFilters(filters)

  const set = (patch: Partial<AttendeeFilters>) => onFiltersChange({ ...filters, ...patch })
  const setAnswer = (fieldId: string, value: string) =>
    onFiltersChange({ ...filters, answers: { ...filters.answers, [fieldId]: value } })

  const optionLabel = (list: Option[], value: string) =>
    (list.find(o => o.value === value)?.label ?? value).replace(/ \(\d+\)$/, '')

  const chips: { key: string; label: string; clear: () => void }[] = [
    filters.status && { key: 'status', label: `Status: ${optionLabel(options.status, filters.status)}`, clear: () => set({ status: '' }) },
    filters.gender && { key: 'gender', label: `Gender: ${optionLabel(options.gender, filters.gender)}`, clear: () => set({ gender: '' }) },
    filters.coupon && { key: 'coupon', label: `Coupon: ${optionLabel(options.coupon, filters.coupon)}`, clear: () => set({ coupon: '' }) },
    filters.checkIn && { key: 'checkin', label: optionLabel(options.checkIn, filters.checkIn), clear: () => set({ checkIn: '' }) },
    filters.showUp && { key: 'showup', label: `Show-up: ${showUpBucketLabel(filters.showUp)}`, clear: () => set({ showUp: '' }) },
    filters.paid && { key: 'paid', label: optionLabel(options.paid, filters.paid), clear: () => set({ paid: '' }) },
    filters.recency && { key: 'recency', label: `Last run: ${optionLabel(options.recency, filters.recency)}`, clear: () => set({ recency: '' }) },
    filters.packageName && { key: 'package', label: `Package: ${filters.packageName}`, clear: () => set({ packageName: '' }) },
    ...options.questions
      .filter(({ field }) => filters.answers[field.id])
      .map(({ field, options: opts }) => ({
        key: `q-${field.id}`,
        label: `${field.label}: ${optionLabel(opts, filters.answers[field.id])}`,
        clear: () => setAnswer(field.id, ''),
      })),
  ].filter((c): c is { key: string; label: string; clear: () => void } => Boolean(c))

  return (
    <div className='px-4 pt-3 flex flex-col gap-3'>
      <div className='flex flex-col lg:flex-row gap-2'>
        <SearchField
          id={`attendee-search-${eventId}`}
          label='Search participants'
          placeholder='Search name, tag, email, phone, coupon, answers…'
          value={filters.search}
          onChange={search => set({ search })}
          className='flex-1'
        />
        <div className='flex gap-2'>
          <AdminSelect
            id={`attendee-sort-${eventId}`}
            label='Sort participants'
            hideLabel
            value={sort}
            options={sortOptions(fields)}
            onChange={v => onSortChange(v as SortKey)}
            icon={<ArrowUpDown size={14} />}
            className='flex-1 lg:w-56'
          />
          <button
            type='button'
            onClick={() => setOpen(o => !o)}
            aria-expanded={open}
            aria-controls={`attendee-filters-${eventId}`}
            className={clsx(
              CONTROL_HEIGHT,
              'inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40',
              activeCount > 0
                ? 'border-white/35 bg-white/8 text-white'
                : 'border-white/10 bg-white/3 text-white/60 hover:border-white/20 hover:text-white',
            )}
          >
            <SlidersHorizontal size={14} aria-hidden='true' />
            Filters
            {activeCount > 0 && <span className='font-mono tabular-nums text-stride-yellow-accent'>{activeCount}</span>}
          </button>
        </div>
      </div>

      {open && (
        <div id={`attendee-filters-${eventId}`} role='group' aria-label='Participant filters' className='rounded-lg border border-white/10 bg-white/3'>
          <div className='flex items-center gap-3 border-b border-white/10 pl-3.5 pr-1.5 py-1'>
            <p className='text-xs font-medium text-white/80'>Filters</p>
            <p className='text-xs text-white/40'>{activeCount > 0 ? `${activeCount} active` : 'None active'}</p>
            {activeCount > 0 && (
              <button
                type='button'
                onClick={() => onFiltersChange({ ...EMPTY_FILTERS, search: filters.search })}
                className='ml-auto min-h-11 sm:min-h-8 rounded-md px-2 text-xs text-white/70 hover:bg-white/8 hover:text-white transition-colors'
              >
                Clear all
              </button>
            )}
            <button
              type='button'
              onClick={() => setOpen(false)}
              aria-label='Hide filters'
              className={clsx(ICON_BUTTON, activeCount === 0 && 'ml-auto')}
            >
              <X size={14} aria-hidden='true' />
            </button>
          </div>
          <div className='grid grid-cols-1 gap-x-3 gap-y-3.5 p-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
            <AdminSelect id={`attendee-showup-${eventId}`} label='Show-up rate' value={filters.showUp} allLabel='Any show-up rate' options={options.showUp} onChange={v => set({ showUp: v })} />
            <AdminSelect id={`attendee-recency-${eventId}`} label='Last run' value={filters.recency} allLabel='Any last run' options={options.recency} onChange={v => set({ recency: v })} />
            <AdminSelect id={`attendee-paid-${eventId}`} label='Paid user' value={filters.paid} allLabel='Paid and unpaid' options={options.paid} onChange={v => set({ paid: v as PaidFilter })} />
            {options.questions.map(({ field, options: opts }) => (
              <AdminSelect
                key={field.id}
                id={`attendee-q-${eventId}-${field.id}`}
                label={field.label || 'Untitled question'}
                value={filters.answers[field.id] ?? ''}
                allLabel='Any answer'
                options={opts}
                onChange={v => setAnswer(field.id, v)}
              />
            ))}
            {options.gender.length > 0 && (
              <AdminSelect id={`attendee-gender-${eventId}`} label='Gender' value={filters.gender} allLabel='All genders' options={options.gender} onChange={v => set({ gender: v })} />
            )}
            {options.coupon.length > 0 && (
              <AdminSelect id={`attendee-coupon-${eventId}`} label='Coupon' value={filters.coupon} allLabel='All' options={options.coupon} onChange={v => set({ coupon: v })} />
            )}
            {options.status.length > 1 && (
              <AdminSelect id={`attendee-status-${eventId}`} label='Status' value={filters.status} allLabel='All statuses' options={options.status} onChange={v => set({ status: v })} />
            )}
            {options.checkIn.length > 0 && (
              <AdminSelect id={`attendee-checkin-${eventId}`} label='Check-in' value={filters.checkIn} allLabel='All' options={options.checkIn} onChange={v => set({ checkIn: v as AttendeeFilters['checkIn'] })} />
            )}
            {packageNames.length > 0 && (
              <AdminSelect
                id={`attendee-package-${eventId}`}
                label='Package'
                value={filters.packageName}
                allLabel='All packages'
                options={packageNames.map(n => ({ value: n, label: withCount(n, options.packages.get(n)) }))}
                onChange={v => set({ packageName: v })}
              />
            )}
          </div>
        </div>
      )}

      {chips.length > 0 && (
        <div className='flex flex-wrap items-center gap-1.5'>
          {chips.map(chip => (
            <button
              key={chip.key}
              type='button'
              onClick={chip.clear}
              aria-label={`Remove filter ${chip.label}`}
              className='inline-flex min-h-8 max-w-full items-center gap-1 rounded-md border border-white/15 bg-white/8 pl-2.5 pr-2 text-xs text-white/85 transition-colors hover:border-white/30 hover:text-white'
            >
              <span className='line-clamp-1 break-all'>{chip.label}</span>
              <X size={12} aria-hidden='true' className='shrink-0' />
            </button>
          ))}
          {chips.length > 1 && (
            <button
              type='button'
              onClick={() => onFiltersChange({ ...EMPTY_FILTERS, search: filters.search })}
              className='min-h-8 px-2 text-xs text-white/50 hover:text-white underline underline-offset-2'
            >
              Clear all
            </button>
          )}
        </div>
      )}
    </div>
  )
}
