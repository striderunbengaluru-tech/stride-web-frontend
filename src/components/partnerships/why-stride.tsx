'use client'

import { useRef } from 'react'
import Image from 'next/image'
import type { WhyUsItem } from '@/app/partnerships/partners-data'
import { gsap, MOTION_OK, useGSAP } from './gsap'

type Props = {
  items: WhyUsItem[]
}

/** Extra image height in px that the parallax travels. Matches `h-[calc(100%+200px)]` below. */
const PARALLAX_PX = 200
const FRAME_CLOSED = 'inset(0% 15% 0% 15% round 1vw)'
const FRAME_OPEN = 'inset(0% 0% 0% 0% round 1vw)'

/**
 * Made With GSAP 121, "Clipped sections gallery". Each reason is its own
 * section with a rectangular clip-path; its caption is `position: fixed` at the
 * middle of the viewport, so the clip is what swaps one caption for the next
 * while the photos travel underneath. The photo frame opens as it enters,
 * closes as it leaves, and the image drifts inside it.
 *
 * The captions rely on no ancestor having a transform or filter (either would
 * capture `position: fixed`), so this section must not sit inside a <Reveal>.
 * Reduced motion: frames stay open and the photos do not drift.
 */
export default function WhyStride({ items }: Props) {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const sections = gsap.utils.toArray<HTMLElement>('.why-section')
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        sections.forEach((section) => {
          const media = section.querySelector<HTMLElement>('.media')
          const img = media?.querySelector('img')
          if (!media || !img) return

          gsap.fromTo(
            media,
            { clipPath: FRAME_CLOSED },
            {
              clipPath: FRAME_OPEN,
              ease: 'power2.out',
              scrollTrigger: { trigger: media, start: 'top bottom', end: 'top 65%', scrub: true },
            },
          )

          gsap.fromTo(
            media,
            { clipPath: FRAME_OPEN },
            {
              clipPath: FRAME_CLOSED,
              ease: 'power2.in',
              immediateRender: false,
              scrollTrigger: { trigger: media, start: 'bottom 35%', end: 'bottom top', scrub: true },
            },
          )

          gsap.fromTo(
            img,
            { y: -PARALLAX_PX },
            {
              y: 0,
              ease: 'none',
              scrollTrigger: { trigger: media, start: 'top bottom', end: 'bottom top', scrub: true },
            },
          )
        })
      })
    },
    { scope: root },
  )

  return (
    <section ref={root} id='why-stride' aria-labelledby='why-stride-title' className='scroll-mt-24'>
      <div className='mx-auto max-w-7xl px-6 pt-24 pb-14 md:pt-36 md:pb-20'>
        <h2
          id='why-stride-title'
          className='max-w-4xl font-libre text-[clamp(2.25rem,5.5vw,4.75rem)] font-bold leading-[1.05] tracking-[-0.02em] text-balance text-white'
        >
          What a partnership gets you.
        </h2>
        <p className='mt-6 max-w-xl text-lg leading-relaxed text-white/80'>
          Stride members run together three times a week, and they tend to buy, eat and train
          together too.
        </p>
      </div>

      {items.map((item, index) => (
        <div
          key={item.id}
          className='why-section mx-auto flex w-[calc(100%-50px)] justify-center border-t border-white/20 py-[25px] [clip-path:polygon(0_0,100%_0,100%_100%,0_100%)]'
        >
          <div className='fixed top-1/2 left-0 z-10 flex w-full -translate-y-1/2 flex-col gap-4 px-[calc(25px+6vw)] md:flex-row md:justify-between md:gap-0 md:px-[25px]'>
            <h3 className='font-libre text-[8.5vw] font-bold leading-none text-white md:w-[32.5%] md:pr-[25px] md:text-[3.2vw]'>
              <span className='text-stride-yellow-accent'>{index + 1}.</span> {item.title}
            </h3>
            <div className='text-[15px] leading-[1.45] text-white md:w-[28%] md:px-[4%] md:text-white/85 xl:text-base'>
              <p>{item.body}</p>
              <ul className='mt-4 space-y-1 font-semibold text-stride-yellow-accent'>
                {item.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className='media relative aspect-[0.8] w-full overflow-hidden [clip-path:inset(0%_15%_0%_15%_round_1vw)] motion-reduce:[clip-path:inset(0%_0%_0%_0%_round_1vw)] md:w-[34vw]'>
            <Image
              src={item.photo.src}
              alt={item.photo.alt}
              width={1400}
              height={933}
              sizes='(max-width: 768px) 100vw, 34vw'
              className='block h-[calc(100%+200px)] w-full max-w-none object-cover motion-reduce:h-full'
            />
            {/* Phones lay the caption over the photo, so the photo is darkened for contrast. */}
            <div className='absolute inset-0 bg-copy-black/65 md:hidden' />
          </div>
        </div>
      ))}
      <div className='mx-auto w-[calc(100%-50px)] border-t border-white/20' />
    </section>
  )
}
