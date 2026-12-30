'use client'

import { useRef } from 'react'
import type { SelectPrivilege } from '@/app/stride-select/select-data'
import { gsap, MOTION_OK, ScrollTrigger, useGSAP } from './gsap'
import { withSelectScript } from './select-script'

const DIMMED_ALPHA = 0.35
/** Sideways drift as a share of the list's width: wide on desktop, slight on phones. */
const DRIFT_DESKTOP = 0.2
const DRIFT_MOBILE = 0.05
const DESKTOP = '(min-width: 768px)'

/**
 * Made With GSAP 107, "Scroll List Index". Each line drifts sideways as it
 * crosses the viewport and settles back, and the line nearest the centre is the
 * lit one. The original pairs it with a fixed image preview; here the side
 * panel carries that privilege's description instead. On phones, and for
 * reduced motion, the descriptions sit under their titles.
 */
export default function SelectPrivileges({ items }: { items: SelectPrivilege[] }) {
  const root = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        const list = root.current?.querySelector<HTMLElement>('.list')
        if (!list) return

        const rows = gsap.utils.toArray<HTMLElement>('.row')
        const details = gsap.utils.toArray<HTMLElement>('.detail')
        const drift = window.matchMedia(DESKTOP).matches ? DRIFT_DESKTOP : DRIFT_MOBILE

        rows.forEach((row) => {
          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: row,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.3,
              invalidateOnRefresh: true,
            },
          })
          const offset = () => list.clientWidth * drift

          tl.to(row, { x: offset, duration: 1, ease: 'power1.inOut' })
          tl.to(row, { x: 0, duration: 1, ease: 'power1.inOut' })
        })

        let currentIndex: number | undefined

        const updateActive = () => {
          const centerY = window.innerHeight / 2
          let closestIndex = -1
          let closestDist = Infinity

          rows.forEach((row, i) => {
            const rect = row.getBoundingClientRect()
            if (centerY < rect.top || centerY > rect.bottom) return

            const dist = Math.abs(rect.top + rect.height / 2 - centerY)
            if (dist < closestDist) {
              closestDist = dist
              closestIndex = i
            }
          })

          if (closestIndex === currentIndex) return

          gsap.fromTo(
            panel.current,
            { scale: 1.1 },
            { scale: 1, rotation: 0, duration: 0.3, ease: 'back.out(2)' },
          )
          rows.forEach((row, i) => {
            gsap.set(row, { autoAlpha: i === closestIndex ? 1 : DIMMED_ALPHA })
          })
          details.forEach((detail, i) => {
            gsap.set(detail, { autoAlpha: i === closestIndex ? 1 : 0 })
          })
          currentIndex = closestIndex
        }

        ScrollTrigger.create({
          trigger: root.current,
          start: 'top bottom',
          end: 'bottom top',
          onUpdate: updateActive,
        })

        updateActive()
      })
    },
    { scope: root },
  )

  return (
    <section
      ref={root}
      aria-labelledby='privileges-title'
      className='overflow-x-clip px-6 py-[8vh] md:px-[5vw] md:py-[30vh]'
    >
      <h2
        id='privileges-title'
        className='mb-[5vh] max-w-2xl font-libre text-xl leading-snug text-white/70 italic md:mb-[22vh] md:text-3xl'
      >
        Six privileges, for as long as you are a member.
      </h2>

      <div className='md:grid md:grid-cols-[26vw_1fr] md:gap-[6vw]'>
        <div aria-hidden='true' className='hidden md:motion-safe:block'>
          <div
            ref={panel}
            className='sticky top-[calc(50svh-4rem)] h-32 origin-left border-t border-select-gold/60 pt-5'
          >
            {items.map((item) => (
              <p
                key={item.title}
                className='detail invisible absolute inset-x-0 top-5 text-lg leading-relaxed text-white/85'
              >
                {withSelectScript(item.body)}
              </p>
            ))}
          </div>
        </div>

        <ul className='list'>
          {items.map((item) => (
            <li key={item.title} className='row py-[3.5vh] will-change-transform md:py-[4.5vh]'>
              <h3 className='font-libre text-[9.5vw] leading-[1.08] tracking-[-0.02em] text-white md:text-[4.4vw]'>
                {withSelectScript(item.title)}
              </h3>
              <p className='mt-3 max-w-md text-base leading-relaxed text-white/75 md:motion-safe:sr-only'>
                {withSelectScript(item.body)}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
