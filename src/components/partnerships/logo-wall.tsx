'use client'

import { useRef } from 'react'
import Image from 'next/image'
import clsx from 'clsx'
import type { Partner } from '@/app/partnerships/partners-data'
import { gsap, MOTION_OK, ScrollTrigger, useGSAP } from './gsap'

type Props = {
  partners: Partner[]
}

/**
 * Ribbon lengths as shares of the partner list. Unequal on purpose: each ribbon
 * travels its own overflow in the same scroll distance, so a longer ribbon
 * moves faster and the three drift against each other.
 */
const RIBBON_SHARES = [0.28, 0.42, 0.3]

function splitIntoRibbons(partners: Partner[]): Partner[][] {
  const ribbons: Partner[][] = []
  let start = 0
  RIBBON_SHARES.forEach((share, i) => {
    const isLast = i === RIBBON_SHARES.length - 1
    const end = isLast ? partners.length : start + Math.round(partners.length * share)
    ribbons.push(partners.slice(start, end))
    start = end
  })
  return ribbons
}

/**
 * Three logo ribbons wider than the screen, pinned while the page scroll drags
 * them sideways (Made With GSAP 065, "Triple marquee parallax"). The tiles get
 * their size from CSS, so unlike the original there is no wait for image loads
 * before measuring. Reduced motion: nothing is pinned and each ribbon scrolls
 * by hand.
 */
export default function LogoWall({ partners }: Props) {
  const pinHeight = useRef<HTMLDivElement>(null)
  const container = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const medias = gsap.utils.toArray<HTMLElement>('.medias')
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        ScrollTrigger.create({
          trigger: pinHeight.current,
          start: 'top top',
          end: 'bottom bottom',
          pin: container.current,
        })

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: pinHeight.current,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
            invalidateOnRefresh: true,
          },
        })

        medias.forEach((media) => {
          tl.to(
            media,
            {
              x: () => -(media.scrollWidth - document.body.clientWidth),
              ease: 'none',
              duration: 1,
            },
            0,
          )
        })
      })
    },
    { scope: pinHeight },
  )

  return (
    <section aria-labelledby='logo-wall-title'>
      <div ref={pinHeight} className='motion-safe:h-[400vh]'>
        <div
          ref={container}
          className='flex w-full flex-col overflow-hidden pt-28 pb-24 motion-safe:h-svh md:pb-2'
        >
          <h2
            id='logo-wall-title'
            className='mx-auto mb-6 w-full max-w-7xl px-6 font-libre text-[clamp(1.75rem,4vw,3.25rem)] font-bold leading-[1.1] tracking-[-0.02em] text-balance text-white md:mb-8'
          >
            Brands that have partnered with Stride
          </h2>

          <div className='flex min-h-0 flex-1 flex-col justify-center gap-2'>
            {splitIntoRibbons(partners).map((ribbon, i) => (
              <ul
                key={i}
                className='medias flex h-[calc(33.33%-16px/3)] w-max gap-2 px-2 motion-reduce:h-32 motion-reduce:w-full motion-reduce:overflow-x-auto'
              >
                {ribbon.map((partner) => (
                  <li
                    key={partner.id}
                    className='media flex aspect-[5/4] h-full md:aspect-[16/10] shrink-0 items-center justify-center rounded-[10px] bg-white'
                  >
                    {partner.logoUrl ? (
                      <Image
                        src={partner.logoUrl}
                        alt={partner.name}
                        width={320}
                        height={128}
                        sizes='(max-width: 768px) 45vw, 240px'
                        loading='eager'
                        fetchPriority='low'
                        className={clsx(
                          'object-contain',
                          partner.largeLogo ? 'h-[62%] w-[86%]' : 'h-auto max-h-[46%] w-auto max-w-[64%]',
                        )}
                      />
                    ) : (
                      <span className='px-4 text-center text-lg font-semibold text-copy-black'>
                        {partner.name}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
