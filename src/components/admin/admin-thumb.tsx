'use client'

import { useState, type ReactNode } from 'react'
import { ImageOff } from 'lucide-react'

const RETRY_PARAM = 'retry'

const STAGE = { FIRST: 0, RETRY: 1, FAILED: 2 } as const
type Stage = (typeof STAGE)[keyof typeof STAGE]

/** The same URL with a marker param, so the browser requests it again instead of reusing the failed response. */
function retryUrl(src: string): string {
  return `${src}${src.includes('?') ? '&' : '?'}${RETRY_PARAM}=1`
}

function Placeholder({ children }: { children: ReactNode }) {
  return <div className='w-full h-full flex items-center justify-center text-white/25'>{children}</div>
}

/**
 * A list thumbnail that survives a failed load. A browser never retries a
 * broken image on its own, so one dropped request would leave a broken-image
 * mark until the next reload. This asks once more, then shows an icon.
 *
 * Fills its parent, which sets the size and shape. Give it `key={src}` where
 * the URL can change, so a new image starts with a clean slate.
 */
export function AdminThumb({ src, alt, empty }: {
  src: string | null
  /** Empty string when the name is already written beside the image. */
  alt: string
  /** Shown when there is no image at all. Defaults to the same icon as a failed load. */
  empty?: ReactNode
}) {
  const [stage, setStage] = useState<Stage>(STAGE.FIRST)

  if (!src) {
    return <Placeholder>{empty ?? <ImageOff size={18} aria-hidden='true' />}</Placeholder>
  }

  if (stage === STAGE.FAILED) {
    return (
      <Placeholder>
        <ImageOff size={18} role='img' aria-label='Image could not be loaded' />
      </Placeholder>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={stage === STAGE.RETRY ? retryUrl(src) : src}
      alt={alt}
      className='w-full h-full object-cover'
      loading='lazy'
      onError={() => setStage(stage === STAGE.FIRST ? STAGE.RETRY : STAGE.FAILED)}
    />
  )
}
