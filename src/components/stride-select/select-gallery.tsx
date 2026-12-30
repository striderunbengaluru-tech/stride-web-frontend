'use client'

import { useRef } from 'react'
import Image from 'next/image'
import type { SelectMoment } from '@/app/stride-select/select-data'
import { gsap, MOTION_OK, useGSAP } from './gsap'
import { withSelectScript } from './select-script'

const FRAME_CLOSED = 'inset(0% 15% 0% 15% round 1vw)'
const FRAME_OPEN = 'inset(0% 0% 0% 0% round 1vw)'
/** How far each photo travels inside its frame. Matches the extra height on the image. */
const PARALLAX_PX = 200

/**
 * Made With GSAP 123, "Clipped sections gallery". Each photo's frame opens as
 * it enters and closes as it leaves, with the photo drifting inside it, while
 * that photo's caption stays locked to the middle of the screen. The lock is
 * CSS alone: the caption is `position: fixed` inside a section with a
 * `clip-path`, so it only shows while its own section is on screen. No
 * ancestor of this component may have a transform, or `fixed` stops meaning
 * the viewport.
 */
export default function SelectGallery({ moments }: { moments: SelectMoment[] }) {
  const root = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        gsap.utils.toArray<HTMLElement>('.media').forEach((media) => {
          const img = media.querySelector('img')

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

          if (img) {
            gsap.fromTo(
              img,
              { y: -PARALLAX_PX },
              {
                y: 0,
                ease: 'none',
                scrollTrigger: { trigger: media, start: 'top bottom', end: 'bottom top', scrub: true },
              },
            )
          }
        })
      })
    },
    { scope: root },
  )

  return (
    <div ref={root}>
      {moments.map((moment) => (
        <section
          key={moment.title}
          className='mx-auto flex w-[calc(100%-3rem)] justify-center border-t border-white/20 py-6 [clip-path:polygon(0_0,100%_0,100%_100%,0_100%)]'
        >
          <div className='fixed inset-x-0 top-28 z-10 mx-6 flex flex-col gap-2 bg-select-black/65 p-5 backdrop-blur-md md:top-1/2 md:mx-0 md:-translate-y-1/2 md:flex-row md:justify-between md:gap-0 md:bg-transparent md:p-0 md:px-6 md:backdrop-blur-none'>
            <h3 className='font-libre text-3xl leading-none tracking-[-0.02em] text-white md:w-[32.5%] md:pr-6 md:text-[3.2vw]'>
              {withSelectScript(moment.title)}
            </h3>
            <p className='text-base leading-snug text-white/80 md:w-[28%] md:px-[4%]'>
              {withSelectScript(moment.body)}
            </p>
          </div>

          <div
            className={`media aspect-[0.8] w-full overflow-hidden md:w-[34vw] [clip-path:inset(0%_0%_0%_0%_round_1vw)]`}
          >
            <Image
              src={moment.photo.src}
              alt={moment.photo.alt}
              width={moment.photo.width}
              height={moment.photo.height}
              sizes='(min-width: 768px) 34vw, 100vw'
              className='block h-[calc(100%+200px)] w-full object-cover grayscale contrast-110'
            />
          </div>
        </section>
      ))}
    </div>
  )
}
