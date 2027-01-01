import { X } from 'lucide-react'

/**
 * Marks a blacklisted runner on every admin list. Admin-only: the runner
 * themselves never sees the word, only a disabled register button.
 */
export function BlacklistBadge() {
  return (
    <span className='inline-flex shrink-0 items-center gap-0.5 rounded border border-red-400/50 bg-red-500/20 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-red-200'>
      <X size={10} strokeWidth={3} aria-hidden='true' />
      Blacklist
    </span>
  )
}
