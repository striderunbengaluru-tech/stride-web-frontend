'use client'

import { useRef } from 'react'
import PartnerWithUsButton from '@/components/partnerships/partner-with-us-button'
import { gsap, MOTION_OK, ScrollTrigger, SplitText, useGSAP } from './gsap'

const STATEMENT = "Don't advertise to athletes. Run with them."

const REACH = ['55K+ on Instagram', '7K+ on WhatsApp', '97+ events a year']

const LINE_HIDDEN = 'linear-gradient(90deg, #000 -25%, transparent 0%)'
const LINE_SHOWN = 'linear-gradient(90deg, #000 100%, transparent 125%)'

/**
 * Made With GSAP 066, "Pinned line mask reveal". The statement is pinned and
 * wiped in one line at a time as the page scrolls, while the block drifts up to
 * keep the line being read near the centre. The hidden state is set from JS, so
 * without motion (or without JS) the full statement is simply there.
 */
export default function StatementCta() {
  const pinHeight = useRef<HTMLDivElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const paragraph = useRef<HTMLParagraphElement>(null)

  useGSAP(
    (_context, contextSafe) => {
      if (!contextSafe) return
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        let split: SplitText | undefined

        // Line breaks are only final once the display face has loaded.
        const build = contextSafe(() => {
          const text = paragraph.current
          if (!text) return

          split = SplitText.create(text, { type: 'lines', linesClass: 'line' })
          const lineHeight = text.clientHeight / split.lines.length

          gsap.set(split.lines, { maskImage: LINE_HIDDEN })
          gsap.set(text, { yPercent: 50 })

          const moveParagraph = (offsetIndex: number) => {
            gsap.killTweensOf(text)
            gsap.to(text, {
              y: (-lineHeight * offsetIndex) / 2,
              duration: 0.2,
              ease: 'power2.inOut',
            })
          }

          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: pinHeight.current,
              start: 'top top',
              end: 'bottom bottom',
              pin: container.current,
              scrub: true,
            },
          })

          split.lines.forEach((line, i) => {
            tl.to(line, {
              maskImage: LINE_SHOWN,
              ease: 'power1.inOut',
              duration: 1,
              onStart: () => moveParagraph(i + 1),
              onReverseComplete: () => moveParagraph(i),
            })
          })

          // This pin is created after the fonts promise, later than triggers
          // further down the page, so positions have to be recalculated.
          ScrollTrigger.sort()
          ScrollTrigger.refresh()
        })

        document.fonts.ready.then(build)

        return () => split?.revert()
      })
    },
    { scope: pinHeight },
  )

  return (
    <section aria-label='Partner with Stride' className='bg-stride-yellow-accent text-copy-black'>
      <div ref={pinHeight} className='motion-safe:h-[200vh]'>
        <div
          ref={container}
          className='relative grid place-items-center px-6 py-24 motion-safe:h-svh motion-safe:py-0 md:px-[2vw]'
        >
          <ul className='mb-10 flex w-full flex-wrap gap-x-6 gap-y-1 font-mono text-xs uppercase motion-safe:absolute motion-safe:top-24 motion-safe:left-6 motion-safe:mb-0 motion-safe:w-auto md:text-sm motion-safe:md:top-auto motion-safe:md:bottom-8 motion-safe:md:left-[2vw] motion-safe:md:flex-col'>
            {REACH.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <p
            ref={paragraph}
            className='w-full font-libre text-[2.75rem] font-bold leading-[1.08] tracking-[-0.02em] md:w-[72vw] md:text-[6.2vw] md:leading-[1.05]'
          >
            {STATEMENT}
          </p>

          <PartnerWithUsButton className='mt-10 inline-flex min-h-12 items-center gap-2.5 justify-self-start rounded-md bg-copy-black px-8 py-4 text-base font-bold text-white transition-transform duration-150 ease-out hover:scale-[1.03] active:scale-[0.97] motion-safe:absolute motion-safe:bottom-24 motion-safe:left-6 motion-safe:mt-0 motion-safe:md:right-[2vw] motion-safe:md:bottom-8 motion-safe:md:left-auto' />
        </div>
      </div>
    </section>
  )
}
