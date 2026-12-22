'use client'

import Link from 'next/link'
import { useLinkStatus } from 'next/link'
import { Loader2 } from 'lucide-react'
import clsx from 'clsx'

// Navigation link with built-in pending feedback: while the route the link
// points to is loading, the label turns yellow and a small spinner appears —
// so a tap never looks like it did nothing (which reads as a dead link,
// especially on slow mobile connections).
const DEFAULT_PENDING_CLASS = 'text-stride-yellow-accent'

function LinkBody({ children, pendingClassName }: { children: React.ReactNode; pendingClassName: string }) {
  const { pending } = useLinkStatus()
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 transition-colors',
        pending && pendingClassName
      )}
    >
      {children}
      {pending && (
        <Loader2 size={12} className='animate-spin shrink-0' aria-hidden='true' />
      )}
    </span>
  )
}

type Props = {
  href: string
  className?: string
  /** Label colour while loading. Override on yellow buttons, where the default yellow would vanish. */
  pendingClassName?: string
  onClick?: () => void
  children: React.ReactNode
}

export function NavLoadingLink({ href, className, pendingClassName = DEFAULT_PENDING_CLASS, onClick, children }: Props) {
  return (
    <Link href={href} className={className} onClick={onClick}>
      <LinkBody pendingClassName={pendingClassName}>{children}</LinkBody>
    </Link>
  )
}
