'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, CircleCheck, CircleX, X } from 'lucide-react'
import { InstagramIcon } from '@/components/ui/brand-icons'
import type { InviteReviewResult, InviteStatus } from '@/types/invite-review'
import { formatDateTimeIST } from '@/lib/utils/ist'

export type InviteRow = {
  id: string
  fullName: string
  email: string
  /** 10-digit Indian mobile, no country code. Null when the form does not ask for one. */
  phone: string | null
  instagram: string
  /** The applicant's free-text answer (Slay: why join; Stride: their goal). */
  answer: string
  status: InviteStatus
  createdAt: string
  reviewedAt: string | null
  reviewedBy: string | null
}

type Decision = 'approve' | 'reject'

type ReviewAction = (inviteId: string) => Promise<InviteReviewResult>

/** The approve button's text while idle and while the action runs. */
export type ApproveLabel = { idle: string; busy: string }

const INVITE_APPROVE_LABEL: ApproveLabel = { idle: 'Approve & email invite', busy: 'Sending invite…' }

type ReviewActions = { approveAction: ReviewAction; rejectAction: ReviewAction; approveLabel?: ApproveLabel }

function ApplicationCard({
  row, approveAction, rejectAction, approveLabel = INVITE_APPROVE_LABEL,
}: { row: InviteRow } & ReviewActions) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<Decision | null>(null)
  const [error, setError] = useState<string | null>(null)

  const decide = (decision: Decision) => {
    if (decision === 'reject' && !window.confirm(`Reject ${row.fullName}'s application? No email is sent.`)) return
    setError(null)
    setBusy(decision)
    startTransition(async () => {
      const result = decision === 'approve'
        ? await approveAction(row.id)
        : await rejectAction(row.id)
      if ('error' in result) setError(result.error)
      else router.refresh()
      setBusy(null)
    })
  }

  return (
    <li className='p-4 transition-colors hover:bg-white/2 sm:p-5'>
      <div className='flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between'>
        <div className='min-w-0 flex-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <h2 className='font-figtree text-sm font-semibold text-white'>{row.fullName}</h2>
            {row.status === 'APPROVED' && (
              <span className='inline-flex items-center gap-1 rounded-md border border-emerald-300/30 bg-emerald-300/10 px-2 py-0.5 text-xs font-medium text-emerald-300'>
                <CircleCheck className='size-3.5' aria-hidden />Approved
              </span>
            )}
            {row.status === 'REJECTED' && (
              <span className='inline-flex items-center gap-1 rounded-md border border-red-300/30 bg-red-300/10 px-2 py-0.5 text-xs font-medium text-red-300'>
                <CircleX className='size-3.5' aria-hidden />Rejected
              </span>
            )}
          </div>
          <dl className='mt-1.5 grid gap-x-6 gap-y-1 text-sm text-white/60 sm:grid-cols-3'>
            <div className='min-w-0'>
              <dt className='sr-only'>Email</dt>
              <dd className='truncate'>
                <a href={`mailto:${row.email}`} className='hover:text-stride-yellow-accent'>{row.email}</a>
              </dd>
            </div>
            {row.phone !== null && (
              <div>
                <dt className='sr-only'>WhatsApp</dt>
                <dd>
                  <a href={`https://wa.me/91${row.phone}`} target='_blank' rel='noopener noreferrer' className='hover:text-stride-yellow-accent'>
                    +91 {row.phone}
                  </a>
                </dd>
              </div>
            )}
            <div>
              <dt className='sr-only'>Instagram</dt>
              <dd>
                <a
                  href={`https://www.instagram.com/${row.instagram}/`}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='inline-flex items-center gap-1.5 hover:text-stride-yellow-accent'
                >
                  <InstagramIcon className='size-3.5' />@{row.instagram}
                </a>
              </dd>
            </div>
          </dl>
          <p className='mt-3 whitespace-pre-line border-l border-white/15 pl-3 text-sm leading-relaxed text-white/85'>{row.answer}</p>
          <p className='mt-3 text-xs text-white/40'>
            Applied {formatDateTimeIST(row.createdAt)}
            {row.reviewedAt && ` · ${row.status === 'APPROVED' ? 'Approved' : 'Rejected'} ${formatDateTimeIST(row.reviewedAt)}${row.reviewedBy ? ` by ${row.reviewedBy}` : ''}`}
          </p>
          {error && <p role='alert' className='mt-3 text-sm font-medium text-red-300'>{error}</p>}
        </div>

        {row.status === 'PENDING' && (
          <div className='flex shrink-0 flex-wrap gap-2'>
            <button
              type='button'
              disabled={pending}
              onClick={() => decide('approve')}
              className='inline-flex min-h-11 items-center gap-1.5 rounded-md bg-stride-yellow-accent px-3.5 text-sm font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90 disabled:cursor-wait disabled:opacity-60 md:min-h-9'
            >
              <Check className='size-4' aria-hidden />
              {busy === 'approve' ? approveLabel.busy : approveLabel.idle}
            </button>
            <button
              type='button'
              disabled={pending}
              onClick={() => decide('reject')}
              className='inline-flex min-h-11 items-center gap-1.5 rounded-md border border-white/15 px-3.5 text-sm font-medium text-white/80 transition-colors hover:border-red-300/60 hover:text-red-300 disabled:cursor-wait disabled:opacity-60 md:min-h-9'
            >
              <X className='size-4' aria-hidden />
              {busy === 'reject' ? 'Rejecting…' : 'Reject'}
            </button>
          </div>
        )}
      </div>
    </li>
  )
}

const EMPTY_COPY: Record<InviteStatus, string> = {
  PENDING: 'No applications waiting. New ones land here.',
  APPROVED: 'No approved applications yet.',
  REJECTED: 'No rejected applications.',
}

type InviteApprovalsClientProps = ReviewActions & { rows: InviteRow[]; status: InviteStatus }

/** The review queue shared by the Slay, Stride and Stride Select tabs; each passes its own server actions. */
export function InviteApprovalsClient({ rows, status, approveAction, rejectAction, approveLabel }: InviteApprovalsClientProps) {
  if (rows.length === 0) {
    return <p className='rounded-lg border border-white/10 bg-white/3 p-10 text-center text-sm text-white/50'>{EMPTY_COPY[status]}</p>
  }
  return (
    <ul className='divide-y divide-white/10 overflow-hidden rounded-lg border border-white/10 bg-white/3'>
      {rows.map((row) => <ApplicationCard key={row.id} row={row} approveAction={approveAction} rejectAction={rejectAction} approveLabel={approveLabel} />)}
    </ul>
  )
}
