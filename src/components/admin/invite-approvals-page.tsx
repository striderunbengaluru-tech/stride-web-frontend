import Link from 'next/link'
import clsx from 'clsx'
import { CircleCheck, CircleX, Hourglass, type LucideIcon } from 'lucide-react'
import { adminClient } from '@/lib/supabase/admin'
import { InviteApprovalsClient, type ApproveLabel, type InviteRow } from '@/components/admin/invite-approvals-client'
import { INVITE_STATUSES, type InviteReviewResult, type InviteStatus } from '@/types/invite-review'

const STATUS_LABELS: Record<InviteStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
}

const STATUS_ICONS: Record<InviteStatus, { icon: LucideIcon; className: string }> = {
  PENDING: { icon: Hourglass, className: 'text-stride-yellow-accent' },
  APPROVED: { icon: CircleCheck, className: 'text-emerald-300' },
  REJECTED: { icon: CircleX, className: 'text-red-300' },
}

const PAGE_SIZE = 25

/**
 * The migration hasn't been run yet: PostgREST's "relation does not exist", or
 * Postgres's "column does not exist" for a table whose review columns are added
 * by a later migration.
 */
const MIGRATION_PENDING_CODES = ['PGRST205', '42703']

/**
 * Which table an approvals tab reads, and what its applicant-specific columns
 * are called. `phoneColumn` is null for a form that does not ask for a number.
 */
export type InviteTableConfig = {
  table: 'slay_invites' | 'community_invites' | 'stride_select_waitlist'
  phoneColumn: 'whatsapp' | 'contact_number' | 'phone' | null
  answerColumn: 'reason' | 'goal'
  migrationFile: string
}

type InviteApprovalsPageProps = {
  config: InviteTableConfig
  title: string
  description: string
  basePath: string
  searchParams: { status?: string; page?: string }
  approveAction: (inviteId: string) => Promise<InviteReviewResult>
  rejectAction: (inviteId: string) => Promise<InviteReviewResult>
  /** The approve button's text. Omit it for a tab whose approval emails an invite. */
  approveLabel?: ApproveLabel
}

function parseStatus(value: string | undefined): InviteStatus {
  return INVITE_STATUSES.find((s) => s === value) ?? 'PENDING'
}

function parsePage(value: string | undefined): number {
  const page = Number.parseInt(value ?? '1', 10)
  return Number.isFinite(page) && page > 0 ? page : 1
}

async function countByStatus(table: InviteTableConfig['table'], status: InviteStatus): Promise<number> {
  const { count } = await adminClient
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('status', status)
  return count ?? 0
}

type RawInviteRow = Record<string, string | null>

function toInviteRow(r: RawInviteRow, config: InviteTableConfig): InviteRow {
  return {
    id: r.id ?? '',
    fullName: r.full_name ?? '',
    email: r.email ?? '',
    // Null also for a row saved before its form asked for a number.
    phone: config.phoneColumn ? r[config.phoneColumn] || null : null,
    instagram: r.instagram ?? '',
    answer: r[config.answerColumn] ?? '',
    status: parseStatus(r.status ?? undefined),
    createdAt: r.created_at ?? '',
    reviewedAt: r.reviewed_at,
    reviewedBy: r.reviewed_by,
  }
}

/**
 * One approvals tab: status cards with counts, then a paged list of one status.
 * Pending is oldest-first (a queue, first come first served); reviewed is
 * newest-first. Callers must gate with requireFullAdmin() before rendering this,
 * because it reads private applications through adminClient.
 */
export async function InviteApprovalsPage({
  config, title, description, basePath, searchParams, approveAction, rejectAction, approveLabel,
}: InviteApprovalsPageProps) {
  const status = parseStatus(searchParams.status)
  const page = parsePage(searchParams.page)
  const from = (page - 1) * PAGE_SIZE
  const columns = [
    'id', 'full_name', 'email', config.phoneColumn, 'instagram', config.answerColumn,
    'status', 'created_at', 'reviewed_at', 'reviewed_by',
  ].filter(Boolean).join(', ')

  const [{ data, error, count }, ...counts] = await Promise.all([
    adminClient
      .from(config.table)
      .select(columns, { count: 'exact' })
      .eq('status', status)
      .order('created_at', { ascending: status === 'PENDING' })
      .range(from, from + PAGE_SIZE - 1),
    ...INVITE_STATUSES.map((s) => countByStatus(config.table, s)),
  ])

  if (error && MIGRATION_PENDING_CODES.includes(error.code)) {
    return (
      <div className='mx-auto max-w-2xl rounded-lg border border-white/10 bg-white/3 p-6 text-white'>
        <h1 className='font-figtree text-xl font-semibold'>{title}</h1>
        <p className='mt-3 text-white/70'>
          The applications table isn&apos;t set up yet. Run{' '}
          <code className='font-mono text-stride-yellow-accent'>{config.migrationFile}</code>{' '}
          in the Supabase SQL Editor, then reload this page.
        </p>
      </div>
    )
  }
  if (error) console.error(`[admin/${config.table}] loading applications failed:`, error.message)

  const rows = ((data ?? []) as unknown as RawInviteRow[]).map((r) => toInviteRow(r, config))
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE))
  const href = (s: InviteStatus, p = 1) => `${basePath}?status=${s}${p > 1 ? `&page=${p}` : ''}`

  return (
    <div className='mx-auto max-w-6xl'>
      <div className='mb-6'>
        <h1 className='font-figtree text-xl font-semibold leading-tight text-white'>{title}</h1>
        <p className='mt-1 text-sm text-white/45'>{description}</p>
      </div>

      <div className='mb-6 grid grid-cols-3 overflow-hidden rounded-lg border-l border-t border-white/10 bg-white/3'>
        {INVITE_STATUSES.map((s, i) => {
          const { icon: Icon, className: iconClass } = STATUS_ICONS[s]
          return (
            <Link
              key={s}
              href={href(s)}
              aria-current={s === status ? 'page' : undefined}
              className={clsx(
                'relative min-h-11 border-b border-r border-white/10 p-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stride-yellow-accent/40',
                // The open status is marked by a yellow rule under its cell.
                s === status ? 'bg-white/6 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-stride-yellow-accent' : 'hover:bg-white/4',
              )}
            >
              <p className='flex items-center gap-1.5 text-xs text-white/50'>
                <Icon className={clsx('size-4 shrink-0', iconClass)} aria-hidden />
                {STATUS_LABELS[s]}
              </p>
              <p className='mt-2 font-mono text-2xl font-semibold leading-none tracking-tight tabular-nums text-white'>{counts[i].toLocaleString('en-IN')}</p>
            </Link>
          )
        })}
      </div>

      <InviteApprovalsClient
        rows={rows}
        status={status}
        approveAction={approveAction}
        rejectAction={rejectAction}
        approveLabel={approveLabel}
      />

      {totalPages > 1 && (
        <nav aria-label='Pages' className='mt-4 flex items-center justify-between text-sm text-white/60'>
          {page > 1 ? (
            <Link href={href(status, page - 1)} className='inline-flex min-h-11 items-center rounded-md border border-white/15 px-3.5 text-white/80 transition-colors hover:bg-white/6 hover:text-white md:min-h-9'>← Previous</Link>
          ) : <span />}
          <span className='font-mono text-xs tabular-nums'>Page {page} of {totalPages}</span>
          {page < totalPages ? (
            <Link href={href(status, page + 1)} className='inline-flex min-h-11 items-center rounded-md border border-white/15 px-3.5 text-white/80 transition-colors hover:bg-white/6 hover:text-white md:min-h-9'>Next →</Link>
          ) : <span />}
        </nav>
      )}
    </div>
  )
}
