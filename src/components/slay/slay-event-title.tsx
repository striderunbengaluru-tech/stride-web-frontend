'use client'

import { useRef } from 'react'
import { gsap, MOTION_OK, SplitText, useGSAP } from './gsap'

/**
 * Past this, the title has been on screen long enough to be read already —
 * replaying the entrance would look like a glitch. Same guard as SlayHero.
 */
const LATE_HYDRATION_MS = 1200

/** The event name in Slay's display face, with the hero's line-rise entrance. */
export function SlayEventTitle({ children }: { children: string }) {
  const title = useRef<HTMLHeadingElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        if (performance.now() > LATE_HYDRATION_MS) return
        const split = SplitText.create(title.current, { type: 'lines,words', mask: 'lines' })
        gsap.from(split.words, { yPercent: 110, duration: 0.9, ease: 'expo.out', stagger: 0.04 })
      })
    },
    { scope: title },
  )

  return (
    <h1 ref={title} className='font-slay text-[clamp(2.5rem,8.5vw,4rem)] uppercase leading-[0.94] text-copy-white'>
      {children}
    </h1>
  )
}
