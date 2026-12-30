import Image from 'next/image'
import { SLAY_LOGOS } from '@/content/slay-photos'

/**
 * Marks a Slay Run Club event in the admin events list. The lime wordmark sits on a solid
 * ink chip rather than straight on the poster, so it reads over any artwork.
 */
export function SlayBadge({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-md border border-copy-white/15 bg-slay-ink px-1.5 py-0.5 ${className}`}>
      <Image
        src={SLAY_LOGOS.wordmarkLime.src}
        alt='Slay Run Club event'
        width={SLAY_LOGOS.wordmarkLime.width}
        height={SLAY_LOGOS.wordmarkLime.height}
        className='h-4 w-auto'
        sizes='32px'
      />
    </span>
  )
}
