'use client'

import { useState, useMemo, useEffect, useRef, useTransition } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { ChevronDown, ChevronUp, Phone, AlertCircle, MapPin, Cake, UserRound, CalendarPlus, Activity, ArrowUpNarrowWide, ArrowDownWideNarrow, X, Gauge, Banknote, TicketCheck, MoreVertical, ShieldCheck, Ban, Undo2, Smile } from 'lucide-react'
import { updateUserRoleAction, setUserBlacklistAction } from '@/lib/actions/admin'
import { BlacklistBadge } from '@/components/admin/blacklist-badge'
import { RoleIcon } from '@/components/ui/role-icon'
import { ROLES, roleLabel } from '@/types/auth'
import { RunnerTagBadge } from '@/components/ui/runner-tag-badge'
import { MILESTONE_TIERS, getMilestone } from '@/lib/milestones'
import { TierBadge } from '@/components/ui/tier-badge'
import { Avatar, Fact, GENDER_LABEL, telHref } from '@/components/admin/user-facts'
import { ageFromDob } from '@/lib/utils/age'
import { formatDateNumericIST } from '@/lib/utils/ist'
import { PaidBadge, RunRecencyBadge, ShowUpBadge } from '@/components/admin/user-signals'
import {
  AdminSelect, Pager, CONTROL_HEIGHT, CONTROL_SURFACE, EmptyState, FIELD_LABEL, ICON_BUTTON, LIST_SURFACE, ROW_HOVER,
  SearchField, Segmented, type SegmentOption,
} from '@/components/admin/admin-ui'
import {
  PAID_FILTER, RUN_RECENCY, SHOW_UP_BUCKETS, SHOW_UP_NA, SHOW_UP_NA_LABEL,
  compareShowUp, matchesPaidFilter, runRecency, showUpBucket, showUpPercent, type PaidFilter,
} from '@/lib/admin/user-stats'

type Run = { eventName: string; eventDate: string | null; checkedInAt: string }

export type UserRow = {
  id: string
  full_name: string | null
  email: string | null
  username: string | null
  role: string
  created_at: string
  avatar_url: string | null
  runner_tag: string | null
  runs_completed: number
  gender: string | null
  date_of_birth: string | null
  contact_number: string | null
  emergency_contact_number: string | null
  location: string | null
  bio: string | null
  /** Barred from new event sign-ups. Existing registrations are unaffected. */
  is_blacklisted: boolean
  confirmed_count: number
  last_active_at: string | null
  runs: Run[]
  /** Finished confirmed sign-ups — the show-up rate's denominator. */
  signups: number
  /** How many of those the runner checked in to. */
  check_ins: number
  /** Has paid for at least one event. */
  paid_user: boolean
  /** How many events they have paid for. */
  paid_events: number
  /** Every confirmed registration, paid or free. */
  confirmed_events: number
  /** Most recent check-in at any non-test event (ISO), or null if they have never run. */
  last_run_at: string | null
  /** Whole IST days since that check-in, worked out on the server. Null = never ran. */
  days_since_run: number | null
}

const showUpStats = (u: UserRow) => ({ signups: u.signups, checkIns: u.check_ins })

type RoleFilter = 'ALL' | 'ADMIN' | 'STRIDE_LEAD' | 'CHECKIN_LEAD' | 'GUEST'

/** Highest access first, the order the filter and the picker both use. */
const ROLE_FILTERS = ['ALL', ROLES.ADMIN, ROLES.STRIDE_LEAD, ROLES.CHECKIN_LEAD, ROLES.GUEST] as const satisfies readonly RoleFilter[]

type SortKey = 'joined' | 'runs' | 'tier' | 'showup'
type SortDir = 'asc' | 'desc'

const SORT_LABEL: Record<SortKey, string> = {
  joined: 'Joined',
  runs: 'Runs',
  tier: 'Milestone',
  showup: 'Show-up',
}

const SORT_OPTIONS: SegmentOption<SortKey>[] = (['joined', 'runs', 'tier', 'showup'] as const)
  .map(key => ({ value: key, label: SORT_LABEL[key] }))


// Tier position from the run count. Milestone tiers are a function of
// `runs_completed`, so this ordering matches the runs ordering — it only differs
// in that everyone inside a band is grouped together.
function tierIndexOf(runs: number): number {
  return MILESTONE_TIERS.findIndex(t => t.key === getMilestone(runs).key)
}

/** Outline tags: staff roles carry the brand accent, a guest stays neutral. */
const ROLE_STYLES: Record<string, string> = {
  ADMIN: 'border-stride-yellow-accent/40 text-stride-yellow-accent',
  STRIDE_LEAD: 'border-stride-yellow-accent/25 text-stride-yellow-accent/80',
  CHECKIN_LEAD: 'border-sky-400/30 text-sky-300',
  GUEST: 'border-white/15 text-white/50',
}

const ROLE_TAG = 'inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-px text-[10px] font-medium uppercase tracking-wide'

/**
 * The roles an admin may assign, described by what they actually grant.
 *
 * The lead roles are worded to head off the obvious misreading: neither is a
 * junior admin. An admin choosing one should be able to see what it opens
 * without having to try it.
 */
const ROLE_OPTIONS = [
  { value: ROLES.ADMIN,        blurb: 'Full access to the admin portal and everything in it.' },
  { value: ROLES.STRIDE_LEAD,  blurb: 'Run staff. Event check-in, plus creating and managing events made by Stride Leads. Cannot see admin-created events, users or club data.' },
  { value: ROLES.CHECKIN_LEAD, blurb: 'Check-in staff. The event check-in screen only. Cannot see events, registrations, users or club data.' },
  { value: ROLES.GUEST,        blurb: 'Standard member. No access to the admin portal.' },
] as const

function fmtDate(d: string | null) {
  return d ? formatDateNumericIST(d) : '—'
}

// How many user cards render at once. Every card carries expandable facts and a
// run history, so the whole club in one list is a heavy DOM — this keeps it flat.
const PAGE_SIZE = 100

export function UsersClient({ users }: { users: UserRow[] }) {
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL')
  // '' = no tier filter. Otherwise a MilestoneTier.key.
  const [tierFilter, setTierFilter] = useState<string>('')
  const [tierPickerOpen, setTierPickerOpen] = useState(false)
  const tierPickerRef = useRef<HTMLDivElement>(null)
  // '' = any. Otherwise a SHOW_UP_BUCKETS key or SHOW_UP_NA.
  const [showUpFilter, setShowUpFilter] = useState<string>('')
  const [paidFilter, setPaidFilter] = useState<PaidFilter>('')
  // '' = any. Otherwise a RUN_RECENCY key.
  const [recencyFilter, setRecencyFilter] = useState<string>('')
  const [sortKey, setSortKey] = useState<SortKey>('joined')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  // 1-based. Every filter and sort control resets this, since page 5 of the old
  // result set means nothing once the set changes.
  const [page, setPage] = useState(1)
  // Pending role-change target — opens the confirmation modal
  const [roleTarget, setRoleTarget] = useState<UserRow | null>(null)
  const [pendingRole, setPendingRole] = useState<string>('GUEST')
  const [roleError, setRoleError] = useState<string | null>(null)
  const [rolePending, startRoleTransition] = useTransition()

  function openRoleModal(user: UserRow) {
    setRoleError(null)
    setPendingRole(user.role)
    setRoleTarget(user)
  }

  // Which row's three-dot menu is open, and the blacklist change awaiting a yes.
  const [menuUserId, setMenuUserId] = useState<string | null>(null)
  const [blacklistTarget, setBlacklistTarget] = useState<UserRow | null>(null)
  const [blacklistError, setBlacklistError] = useState<string | null>(null)
  const [blacklistPending, startBlacklistTransition] = useTransition()

  function openBlacklistModal(user: UserRow) {
    setBlacklistError(null)
    setBlacklistTarget(user)
  }

  // Tap-away and Escape close the open row menu.
  useEffect(() => {
    if (!menuUserId) return
    function onDown(e: MouseEvent | TouchEvent) {
      if (!(e.target as Element).closest('[data-user-menu]')) setMenuUserId(null)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuUserId(null)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown, { passive: true })
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuUserId])

  const roleOptions = useMemo<SegmentOption<RoleFilter>[]>(() =>
    ROLE_FILTERS.map(key => ({
      value: key,
      label: key === 'ALL' ? 'All' : roleLabel(key),
      icon: key === 'ALL' ? undefined : <RoleIcon role={key} />,
      count: key === 'ALL' ? users.length : users.filter(u => u.role === key).length,
    })), [users])

  // Counts are over every user, so they stay put while other filters change.
  const signalOptions = useMemo(() => {
    const perBucket = new Map<string, number>()
    const perRecency = new Map<string, number>()
    let paid = 0
    for (const u of users) {
      const recency = runRecency(u.days_since_run).key
      perRecency.set(recency, (perRecency.get(recency) ?? 0) + 1)
      const key = showUpBucket(showUpStats(u))
      perBucket.set(key, (perBucket.get(key) ?? 0) + 1)
      if (u.paid_user) paid += 1
    }
    const withCount = (label: string, n: number | undefined) => `${label} (${n ?? 0})`
    return {
      showUp: [
        ...SHOW_UP_BUCKETS.map(b => ({ value: b.key as string, label: withCount(b.label, perBucket.get(b.key)) })),
        { value: SHOW_UP_NA, label: withCount(SHOW_UP_NA_LABEL, perBucket.get(SHOW_UP_NA)) },
      ],
      recency: RUN_RECENCY.map(band => ({ value: band.key as string, label: withCount(`${band.emoji} ${band.short}`, perRecency.get(band.key)) })),
      paid: [
        { value: PAID_FILTER.PAID, label: withCount('Paid users', paid) },
        { value: PAID_FILTER.NEVER, label: withCount('Never paid', users.length - paid) },
      ],
    }
  }, [users])

  // Headcount per tier, shown next to each option so the admin can see where the
  // club actually sits before filtering to an empty band.
  const tierCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const u of users) {
      const key = getMilestone(u.runs_completed).key
      counts[key] = (counts[key] ?? 0) + 1
    }
    return counts
  }, [users])

  const selectedTier = tierFilter ? MILESTONE_TIERS.find(t => t.key === tierFilter) ?? null : null

  // Click-outside to close, matching the event picker on /admin/check-in.
  useEffect(() => {
    if (!tierPickerOpen) return
    function onDown(e: MouseEvent | TouchEvent) {
      if (tierPickerRef.current && !tierPickerRef.current.contains(e.target as Node)) setTierPickerOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown, { passive: true })
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
    }
  }, [tierPickerOpen])

  const filtered = useMemo(() => {
    let result = users
    if (roleFilter !== 'ALL') result = result.filter(u => u.role === roleFilter)
    if (tierFilter) result = result.filter(u => getMilestone(u.runs_completed).key === tierFilter)
    if (showUpFilter) result = result.filter(u => showUpBucket(showUpStats(u)) === showUpFilter)
    if (paidFilter) result = result.filter(u => matchesPaidFilter(u.paid_user, paidFilter))
    if (recencyFilter) result = result.filter(u => runRecency(u.days_since_run).key === recencyFilter)
    const q = search.trim().toLowerCase()
    if (q) result = result.filter(u =>
      u.full_name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.username?.toLowerCase().includes(q) ||
      u.runner_tag?.toLowerCase().includes(q)
    )

    // Copy before sorting — `result` can still be the `users` prop array.
    const sorted = [...result].sort((a, b) => {
      // Unrated runners sort last whichever way the arrow points.
      if (sortKey === 'showup') return compareShowUp(showUpStats(a), showUpStats(b), sortDir)
      const dir = sortDir === 'asc' ? 1 : -1
      if (sortKey === 'joined') {
        return dir * (new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      }
      if (sortKey === 'tier') {
        const delta = tierIndexOf(a.runs_completed) - tierIndexOf(b.runs_completed)
        // Same tier — order by runs inside it so the list stays meaningful.
        return dir * (delta !== 0 ? delta : a.runs_completed - b.runs_completed)
      }
      return dir * (a.runs_completed - b.runs_completed)
    })
    return sorted
  }, [users, search, roleFilter, tierFilter, showUpFilter, paidFilter, recencyFilter, sortKey, sortDir])

  // Clamped rather than reset, so a filter that shrinks the list past the current
  // page lands on the last real page instead of rendering nothing.
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const sliceStart = (currentPage - 1) * PAGE_SIZE
  const visible = filtered.slice(sliceStart, sliceStart + PAGE_SIZE)

  const hasFilters = Boolean(search.trim()) || roleFilter !== 'ALL' || Boolean(tierFilter) || Boolean(showUpFilter) || Boolean(paidFilter) || Boolean(recencyFilter)

  function clearFilters() {
    setSearch('')
    setRoleFilter('ALL')
    setTierFilter('')
    setShowUpFilter('')
    setPaidFilter('')
    setRecencyFilter('')
    setPage(1)
  }

  function goToPage(next: number) {
    setPage(Math.min(Math.max(next, 1), totalPages))
    // The list is long enough that paging without this leaves the admin
    // mid-list on the new page.
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // ── Role picker ──
  // Four roles means a choice, not a toggle. The blurb under each option is
  // the point of the design: an admin granting a lead role needs to see exactly
  // what it buys before they grant it.
  const roleUnchanged = pendingRole === roleTarget?.role
  const modal = roleTarget ? createPortal(
    <div className='fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4' onClick={() => setRoleTarget(null)}>
      <div role='dialog' aria-modal='true' aria-labelledby='change-role-title' className='bg-stride-purple-primary border border-white/15 rounded-lg p-5 w-full max-w-md shadow-2xl' onClick={e => e.stopPropagation()}>
        <h2 id='change-role-title' className='text-white font-semibold text-base mb-1.5'>Change role</h2>
        <p className='text-white/60 text-sm mb-5'>
          <span className='text-white font-medium'>{roleTarget.full_name ?? roleTarget.email ?? roleTarget.username ?? 'This user'}</span>
          {' '}is currently <span className='text-white font-medium'>{roleLabel(roleTarget.role)}</span>.
        </p>

        <div role='radiogroup' aria-label='Role' className='flex flex-col gap-2 mb-5'>
          {ROLE_OPTIONS.map(opt => {
            const selected = pendingRole === opt.value
            return (
              <button
                key={opt.value}
                type='button'
                role='radio'
                aria-checked={selected}
                disabled={rolePending}
                onClick={() => setPendingRole(opt.value)}
                className={`text-left rounded-md border px-3.5 py-2.5 transition-colors disabled:opacity-60 ${
                  selected
                    ? 'border-stride-yellow-accent/60 bg-stride-yellow-accent/10'
                    : 'border-white/10 bg-white/3 hover:border-white/25'
                }`}
              >
                <span className={`flex items-center gap-1.5 text-sm font-semibold ${selected ? 'text-stride-yellow-accent' : 'text-white'}`}>
                  <RoleIcon role={opt.value} size={14} />
                  {roleLabel(opt.value)}
                </span>
                <span className='block text-white/50 text-xs mt-0.5 leading-relaxed'>{opt.blurb}</span>
              </button>
            )
          })}
        </div>

        {roleError && (
          <div role='alert' className='bg-red-500/10 border border-red-500/30 rounded-md px-3 py-2.5 text-red-400 text-xs mb-4'>
            {roleError}
          </div>
        )}
        <div className='flex gap-2'>
          <button
            type='button'
            onClick={() => setRoleTarget(null)}
            disabled={rolePending}
            className='flex-1 min-h-11 sm:min-h-9 rounded-md border border-white/15 text-white/70 text-sm hover:border-white/30 hover:text-white transition-colors disabled:opacity-60'
          >
            Cancel
          </button>
          <button
            type='button'
            disabled={rolePending || roleUnchanged}
            onClick={() => {
              const target = roleTarget
              const next = pendingRole
              startRoleTransition(async () => {
                const result = await updateUserRoleAction(target.id, next)
                if (result?.error) setRoleError(result.error)
                else setRoleTarget(null)
              })
            }}
            className='flex-1 min-h-11 sm:min-h-9 rounded-md font-semibold text-sm transition-colors disabled:opacity-40 bg-stride-yellow-accent text-copy-black hover:bg-stride-yellow-accent/90'
          >
            {rolePending ? 'Updating…' : roleUnchanged ? 'No change' : `Make ${pendingRole.toLowerCase()}`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  ) : null

  // ── Blacklist confirmation ──
  const lifting = blacklistTarget?.is_blacklisted === true
  const blacklistName = blacklistTarget?.full_name ?? blacklistTarget?.email ?? blacklistTarget?.username ?? 'this user'
  const blacklistModal = blacklistTarget ? createPortal(
    <div className='fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4' onClick={() => { if (!blacklistPending) setBlacklistTarget(null) }}>
      <div role='alertdialog' aria-modal='true' aria-labelledby='blacklist-title' aria-describedby='blacklist-body' className='bg-stride-purple-primary border border-white/15 rounded-lg p-5 w-full max-w-md shadow-2xl' onClick={e => e.stopPropagation()}>
        <h2 id='blacklist-title' className='text-white font-semibold text-base mb-1.5'>
          {lifting ? 'Remove from blacklist' : 'Blacklist user'}
        </h2>
        <p id='blacklist-body' className='text-white/60 text-sm mb-5 leading-relaxed'>
          {lifting ? 'You are removing ' : 'You are blacklisting '}
          <span className='text-white font-medium'>{blacklistName}</span>
          {lifting
            ? ' from the blacklist. They will be able to sign up for events again. Do you want to proceed?'
            : '. They will not be able to sign up for any event. Registrations they already hold are kept. Do you want to proceed?'}
        </p>

        {blacklistError && (
          <div role='alert' className='bg-red-500/10 border border-red-500/30 rounded-md px-3 py-2.5 text-red-400 text-xs mb-4'>
            {blacklistError}
          </div>
        )}
        <div className='flex gap-2'>
          <button
            type='button'
            autoFocus
            onClick={() => setBlacklistTarget(null)}
            disabled={blacklistPending}
            className='flex-1 min-h-11 sm:min-h-9 rounded-md border border-white/15 text-white/70 text-sm hover:border-white/30 hover:text-white transition-colors disabled:opacity-60'
          >
            No
          </button>
          <button
            type='button'
            disabled={blacklistPending}
            onClick={() => {
              const target = blacklistTarget
              startBlacklistTransition(async () => {
                const result = await setUserBlacklistAction(target.id, !target.is_blacklisted)
                if (result?.error) setBlacklistError(result.error)
                else setBlacklistTarget(null)
              })
            }}
            className={clsx(
              'flex-1 min-h-11 sm:min-h-9 rounded-md font-semibold text-sm transition-colors disabled:opacity-40',
              lifting
                ? 'bg-stride-yellow-accent text-copy-black hover:bg-stride-yellow-accent/90'
                : 'bg-red-600 text-white hover:bg-red-500',
            )}
          >
            {blacklistPending ? 'Updating…' : lifting ? 'Yes, remove' : 'Yes, blacklist'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  ) : null

  return (
    <div className='space-y-3'>
      {modal}
      {blacklistModal}

      {/* Search, then every filter on one wrapping row */}
      <SearchField
        id='admin-users-search'
        label='Search users'
        placeholder='Search name, email, username, or tag…'
        value={search}
        onChange={value => { setSearch(value); setPage(1) }}
      />
      <div className='flex flex-wrap items-center gap-2'>
        <Segmented
          label='Filter by role'
          options={roleOptions}
          value={roleFilter}
          onChange={value => { setRoleFilter(value); setPage(1) }}
        />

        {/* Milestone tier filter — badge + name, clearable */}
        <div ref={tierPickerRef} className='relative'>
          <div className={clsx(CONTROL_SURFACE, 'flex items-center', selectedTier && 'border-white/35 bg-white/8')}>
            <button
              type='button'
              onClick={() => setTierPickerOpen(o => !o)}
              aria-expanded={tierPickerOpen}
              aria-haspopup='listbox'
              className={clsx(CONTROL_HEIGHT, 'flex items-center gap-2 rounded-md px-3 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40')}
            >
              {selectedTier ? (
                <>
                  <TierBadge tier={selectedTier} size='xs' decorative />
                  <span>{selectedTier.label}</span>
                </>
              ) : (
                <span>All tiers</span>
              )}
              <ChevronDown size={14} className={clsx('text-white/35 transition-transform', tierPickerOpen && 'rotate-180')} aria-hidden='true' />
            </button>
            {selectedTier && (
              <button
                type='button'
                onClick={() => { setTierFilter(''); setTierPickerOpen(false); setPage(1) }}
                aria-label='Clear milestone filter'
                className={ICON_BUTTON}
              >
                <X size={14} aria-hidden='true' />
              </button>
            )}
          </div>

          {tierPickerOpen && (
            <div
              role='listbox'
              aria-label='Filter by milestone tier'
              className='absolute left-0 top-full mt-1 z-30 w-60 bg-stride-purple-primary border border-white/15 rounded-md shadow-2xl overflow-hidden'
            >
              <button
                type='button'
                role='option'
                aria-selected={!tierFilter}
                onClick={() => { setTierFilter(''); setTierPickerOpen(false); setPage(1) }}
                className={clsx(
                  'w-full min-h-11 sm:min-h-9 text-left px-3 py-2 flex items-center gap-2.5 text-xs transition-colors border-b border-white/10 hover:bg-white/5',
                  !tierFilter ? 'bg-white/8 text-white' : 'text-white/70',
                )}
              >
                <span className='w-6 shrink-0' aria-hidden='true' />
                <span className='flex-1 font-medium'>All tiers</span>
                <span className='text-white/40 font-mono tabular-nums'>{users.length}</span>
              </button>
              {MILESTONE_TIERS.map(tier => (
                <button
                  key={tier.key}
                  type='button'
                  role='option'
                  aria-selected={tierFilter === tier.key}
                  onClick={() => { setTierFilter(tier.key); setTierPickerOpen(false); setPage(1) }}
                  className={clsx(
                    'w-full min-h-11 sm:min-h-9 text-left px-3 py-2 flex items-center gap-2.5 text-xs transition-colors border-b border-white/10 last:border-b-0 hover:bg-white/5',
                    tierFilter === tier.key ? 'bg-white/8 text-white' : 'text-white/70',
                  )}
                >
                  <TierBadge tier={tier} size='sm' decorative />
                  <span className='flex-1 font-medium line-clamp-1'>{tier.label}</span>
                  <span className='text-white/40 font-mono tabular-nums'>{tierCounts[tier.key] ?? 0}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <AdminSelect
          id='admin-users-showup'
          label='Filter by show-up rate'
          hideLabel
          value={showUpFilter}
          allLabel='Any show-up rate'
          options={signalOptions.showUp}
          onChange={value => { setShowUpFilter(value); setPage(1) }}
          icon={<Gauge size={14} />}
          className='w-full sm:w-52'
        />
        <AdminSelect
          id='admin-users-recency'
          label='Filter by last run'
          hideLabel
          value={recencyFilter}
          allLabel='Any last run'
          options={signalOptions.recency}
          onChange={value => { setRecencyFilter(value); setPage(1) }}
          icon={<Smile size={14} />}
          className='w-full sm:w-52'
        />
        <AdminSelect
          id='admin-users-paid'
          label='Filter by paid users'
          hideLabel
          value={paidFilter}
          allLabel='Paid and unpaid'
          options={signalOptions.paid}
          onChange={value => { setPaidFilter(value as PaidFilter); setPage(1) }}
          icon={<Banknote size={14} />}
          className='w-full sm:w-48'
        />

        {/* Sort — key picker + direction toggle */}
        <div className='flex items-center gap-1 lg:ml-auto'>
          <span className={clsx(FIELD_LABEL, 'mr-1')}>Sort</span>
          <Segmented
            label='Sort users by'
            options={SORT_OPTIONS}
            value={sortKey}
            onChange={value => { setSortKey(value); setPage(1) }}
          />
          <button
            type='button'
            onClick={() => { setSortDir(d => (d === 'asc' ? 'desc' : 'asc')); setPage(1) }}
            title={sortDir === 'asc' ? 'Ascending — click for descending' : 'Descending — click for ascending'}
            aria-label={`Sort direction: ${sortDir === 'asc' ? 'ascending' : 'descending'}`}
            className={ICON_BUTTON}
          >
            {sortDir === 'asc'
              ? <ArrowUpNarrowWide size={15} aria-hidden='true' />
              : <ArrowDownWideNarrow size={15} aria-hidden='true' />}
          </button>
        </div>
      </div>

      {/* Result count — and the one way back out of a stack of filters */}
      <div className='flex min-h-6 items-center gap-3 text-xs text-white/45'>
        <p className='font-mono tabular-nums' aria-live='polite'>
          {hasFilters
            ? `${filtered.length.toLocaleString('en-IN')} of ${users.length.toLocaleString('en-IN')} users`
            : `${users.length.toLocaleString('en-IN')} users`}
        </p>
        {hasFilters && (
          <button
            type='button'
            onClick={clearFilters}
            className='text-white/70 underline underline-offset-2 hover:text-white'
          >
            Clear filters
          </button>
        )}
        {/* Also above the list: at 100 rows a page, the pager at the bottom is
            a long scroll away and easy to never find. */}
        <Pager
          compact
          label='User list pages, top'
          page={currentPage}
          totalPages={totalPages}
          start={sliceStart}
          shown={visible.length}
          total={filtered.length}
          onPage={goToPage}
          className='ml-auto'
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState>No users match these filters.</EmptyState>
      ) : (
        // No overflow-hidden: the badge tooltips must be able to escape a row.
        <div className={LIST_SURFACE}>
          {/* Column headings — only where the columns actually line up */}
          <div className={clsx(FIELD_LABEL, 'hidden lg:flex items-center gap-3 px-4 py-2 rounded-t-lg bg-white/3')}>
            <span className='flex-1'>User</span>
            <span className='w-36'>Milestone</span>
            <span className='w-12 text-right'>Runs</span>
            <span className='w-32 text-center'>Role</span>
            <span className='w-20' aria-hidden='true' />
          </div>

          {visible.map(u => {
            const isExpanded = expandedId === u.id
            const profileHref = u.username ? `/profile/${u.username}` : null
            const displayName = u.full_name ?? '—'
            const tier = getMilestone(u.runs_completed)
            const percent = showUpPercent(showUpStats(u))
            const menuOpen = menuUserId === u.id

            return (
              <div key={u.id} className='first:rounded-t-lg last:rounded-b-lg'>
                {/* Main row */}
                <div className={clsx('flex items-center gap-3 px-3 py-2.5 sm:px-4', ROW_HOVER, isExpanded && 'bg-white/3')}>

                  {/* Avatar */}
                  {profileHref ? (
                    <a href={profileHref} target='_blank' rel='noopener noreferrer' aria-label={`Open ${displayName}'s profile`} className='shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/60'>
                      <Avatar url={u.avatar_url} name={u.full_name} size='md' />
                    </a>
                  ) : (
                    <Avatar url={u.avatar_url} name={displayName} size='md' />
                  )}

                  {/* Name + signals + email */}
                  <div className='flex-1 min-w-0'>
                    <div className='flex items-center gap-1.5 flex-wrap'>
                      {profileHref ? (
                        <a href={profileHref} target='_blank' rel='noopener noreferrer'
                          className='text-white font-medium text-sm hover:underline underline-offset-2 truncate max-w-40 sm:max-w-none'>
                          {displayName}
                        </a>
                      ) : (
                        <p className='font-medium text-sm truncate text-white'>
                          {displayName}
                        </p>
                      )}
                      {u.runner_tag && <RunnerTagBadge tag={u.runner_tag} size='xs' />}
                      <PaidBadge paidEvents={u.paid_events} confirmedEvents={u.confirmed_events} />
                      <ShowUpBadge stats={showUpStats(u)} />
                      <RunRecencyBadge daysSinceRun={u.days_since_run} lastRunAt={u.last_run_at} />
                      {u.is_blacklisted && <BlacklistBadge />}
                    </div>
                    <p className='text-white/45 text-xs truncate mt-0.5'>{u.email}</p>
                    <p className='text-white/30 text-xs truncate'>
                      {u.username ? `@${u.username}` : '—'}
                      {' · '}
                      Joined {fmtDate(u.created_at)}
                    </p>
                  </div>

                  {/* Tier, runs and role sit in the row once it
                      is wide enough (from md the sidebar takes 240px, so that is
                      lg). Below that they drop to the strip under the name. */}
                  <div className='hidden lg:flex items-center gap-1.5 w-36 shrink-0'>
                    <TierBadge tier={tier} size='sm' decorative />
                    <span className='line-clamp-1 text-white/60 text-xs'>{tier.label}</span>
                  </div>

                  {/* Runs — fixed width so alignment never shifts */}
                  <p className='hidden lg:block w-12 shrink-0 text-right font-mono text-sm tabular-nums text-white'>
                    {u.runs_completed}
                  </p>

                  {/* Role tag — fixed width, sized for the longest label (Check-in Lead) */}
                  <div className='hidden lg:flex w-32 shrink-0 justify-center'>
                    <span className={clsx(ROLE_TAG, ROLE_STYLES[u.role] ?? ROLE_STYLES.GUEST)}><RoleIcon role={u.role} size={10} />{roleLabel(u.role)}</span>
                  </div>

                  <div className='flex lg:w-20 shrink-0 items-center justify-end gap-1'>
                    {/* Row actions */}
                    <div data-user-menu className='relative'>
                      <button
                        type='button'
                        onClick={() => setMenuUserId(menuOpen ? null : u.id)}
                        aria-haspopup='menu'
                        aria-expanded={menuOpen}
                        aria-label={`Actions for ${displayName}`}
                        className={ICON_BUTTON}
                      >
                        <MoreVertical size={15} aria-hidden='true' />
                      </button>
                      {menuOpen && (
                        <div
                          role='menu'
                          aria-label={`Actions for ${displayName}`}
                          className='absolute right-0 top-full z-30 mt-1 w-56 overflow-hidden rounded-md border border-white/15 bg-stride-purple-primary shadow-2xl'
                        >
                          <button
                            type='button'
                            role='menuitem'
                            onClick={() => { setMenuUserId(null); openRoleModal(u) }}
                            className='flex w-full min-h-11 items-center gap-2.5 border-b border-white/10 px-3 py-2 text-left text-sm text-white/80 transition-colors hover:bg-white/5 hover:text-white'
                          >
                            <ShieldCheck size={15} className='shrink-0 text-white/50' aria-hidden='true' />
                            Change role
                          </button>
                          <button
                            type='button'
                            role='menuitem'
                            onClick={() => { setMenuUserId(null); openBlacklistModal(u) }}
                            className={clsx(
                              'flex w-full min-h-11 items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-white/5',
                              u.is_blacklisted ? 'text-white/80 hover:text-white' : 'text-red-300 hover:text-red-200',
                            )}
                          >
                            {u.is_blacklisted
                              ? <Undo2 size={15} className='shrink-0 text-white/50' aria-hidden='true' />
                              : <Ban size={15} className='shrink-0' aria-hidden='true' />}
                            {u.is_blacklisted ? 'Remove from blacklist' : 'Blacklist'}
                          </button>
                        </div>
                      )}
                    </div>
                    {/* Always available so admins can drill into any user */}
                    <button
                      type='button'
                      onClick={() => setExpandedId(isExpanded ? null : u.id)}
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? `Hide details for ${displayName}` : `Show details for ${displayName}`}
                      className={ICON_BUTTON}
                    >
                      {isExpanded ? <ChevronUp size={14} aria-hidden='true' /> : <ChevronDown size={14} aria-hidden='true' />}
                    </button>
                  </div>
                </div>

                {/* Narrow: tier, runs and role. The tier badge stays
                    visible here — with a tier filter on, a filtered list has to
                    show the tier it was filtered by. */}
                <div className='lg:hidden flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pb-2.5 sm:px-4'>
                  <TierBadge tier={tier} size='sm' decorative={false} />
                  <span className='text-xs text-white/60'>
                    <span className='font-mono tabular-nums text-white'>{u.runs_completed}</span> runs
                  </span>
                  <span className={clsx(ROLE_TAG, ROLE_STYLES[u.role] ?? ROLE_STYLES.GUEST)}><RoleIcon role={u.role} size={10} />{roleLabel(u.role)}</span>
                </div>

                {/* Expanded details — profile facts + run history */}
                {isExpanded && (
                  <div className='border-t border-white/10 bg-white/2'>

                    {/* Profile facts grid */}
                    <div className='px-4 py-4'>
                      <p className={clsx(FIELD_LABEL, 'mb-3')}>Profile</p>
                      <div className='grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3'>
                        <Fact icon={<CalendarPlus size={12} />} label='Joined' value={fmtDate(u.created_at)} />
                        <Fact icon={<Activity size={12} />} label='Last active' value={u.last_active_at ? fmtDate(u.last_active_at) : '—'} />
                        <Fact icon={<UserRound size={12} />} label='Gender' value={u.gender ? GENDER_LABEL[u.gender] ?? u.gender : '—'} />
                        <Fact icon={<Cake size={12} />} label='Age' value={(() => {
                          const age = ageFromDob(u.date_of_birth)
                          return age !== null ? `${age} years` : '—'
                        })()} />
                        <Fact
                          icon={<Phone size={12} />}
                          label='Contact'
                          value={u.contact_number ?? '—'}
                          href={telHref(u.contact_number)}
                        />
                        <Fact
                          icon={<AlertCircle size={12} />}
                          label='Emergency contact'
                          value={u.emergency_contact_number ?? '—'}
                          href={telHref(u.emergency_contact_number)}
                        />
                        <Fact icon={<MapPin size={12} />} label='Location' value={u.location ?? '—'} />
                        <Fact
                          icon={<TicketCheck size={12} />}
                          label='Confirmed registrations'
                          value={`${u.confirmed_count} · ${u.runs.length} checked in`}
                        />
                        <Fact
                          icon={<Gauge size={12} />}
                          label='Show-up rate'
                          value={`${percent === null ? 'NA' : `${percent}%`} · ${u.check_ins} of ${u.signups} finished sign-ups`}
                        />
                        <Fact
                          icon={<Banknote size={12} />}
                          label='Paid user'
                          value={u.paid_user ? `Yes · paid for ${u.paid_events} of ${u.confirmed_events} confirmed events` : 'No paid event yet'}
                        />
                      </div>
                      {u.bio && (
                        <div className='mt-4 pt-3 border-t border-white/10'>
                          <p className={clsx(FIELD_LABEL, 'mb-1.5')}>Bio</p>
                          <p className='text-white/70 text-sm leading-snug line-clamp-3'>{u.bio}</p>
                        </div>
                      )}
                    </div>

                    {/* Run history */}
                    {u.runs.length > 0 && (
                      <div className='px-4 py-3 border-t border-white/10 space-y-2'>
                        <p className={clsx(FIELD_LABEL, 'mb-2.5')}>Run history</p>
                        {u.runs.map((run, i) => (
                          <div key={i} className='flex items-center justify-between gap-3'>
                            <p className='text-white/70 text-sm truncate'>{run.eventName}</p>
                            <p className='text-white/40 text-xs font-mono tabular-nums shrink-0'>{fmtDate(run.checkedInAt)}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <Pager
        label='User list pages'
        page={currentPage}
        totalPages={totalPages}
        start={sliceStart}
        shown={visible.length}
        total={filtered.length}
        onPage={goToPage}
        className='mt-5'
      />
    </div>
  )
}
