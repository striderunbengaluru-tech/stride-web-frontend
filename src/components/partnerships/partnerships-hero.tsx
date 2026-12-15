'use client'

import { useRef } from 'react'
import Image from 'next/image'
import { ArrowDown } from 'lucide-react'
import PartnerWithUsButton from '@/components/partnerships/partner-with-us-button'
import { gsap, MOTION_OK, useGSAP } from './gsap'

const HERO_PHOTO =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/hero-40.webp'

const HEADLINE = ["Partner with India's", 'fittest community.']

/**
 * Past this, the page has been on screen long enough that the headline is
 * already read. Replaying the entrance would look like a glitch.
 */
const LATE_HYDRATION_MS = 1200

// Made With GSAP 022, "Progressive sentences": each word sits in a clipped box
// and its inner span rises into it. Played once on load here, not scrubbed.
const WORD_RISE_S = 1
const WORD_STAGGER_S = 0.08

function MaskedWords({ text }: { text: string }) {
  return text.split(' ').map((word, i) => (
    <span key={i}>
      {i > 0 && ' '}
      <span className='word relative -my-[0.14em] inline-block overflow-hidden align-bottom'>
        <span className='block py-[0.14em] will-change-transform'>{word}</span>
      </span>
    </span>
  ))
}

export default function PartnershipsHero() {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        if (performance.now() > LATE_HYDRATION_MS) return

        const words = gsap.utils.toArray<HTMLElement>('.word > span')

        gsap.from(words, {
          y: '100%',
          duration: WORD_RISE_S,
          stagger: WORD_STAGGER_S,
          ease: 'power4.out',
        })

        gsap.from('.hero-fade', {
          y: 24,
          autoAlpha: 0,
          duration: 0.8,
          ease: 'expo.out',
          stagger: 0.1,
          delay: words.length * WORD_STAGGER_S,
        })
      })
    },
    { scope: root },
  )

  return (
    <section
      ref={root}
      className='relative flex min-h-svh flex-col justify-end overflow-clip px-6 pt-32 pb-12 md:pb-16'
    >
      <Image
        src={HERO_PHOTO}
        alt=''
        fill
        priority
        sizes='100vw'
        className='object-cover'
      />
      <div className='absolute inset-0 bg-linear-to-t from-stride-purple-primary via-stride-purple-primary/75 to-stride-purple-primary/35' />

      <div className='relative mx-auto w-full max-w-7xl'>
        <h1
          aria-label={HEADLINE.join(' ')}
          className='mb-6 font-libre text-[clamp(2.5rem,7.2vw,6rem)] font-bold leading-[1.04] tracking-[-0.02em] text-white'
        >
          <span aria-hidden='true' className='block'>
            <MaskedWords text={HEADLINE[0]} />
          </span>
          <span aria-hidden='true' className='block text-stride-yellow-accent'>
            <MaskedWords text={HEADLINE[1]} />
          </span>
        </h1>

        <div className='flex flex-col gap-8 md:flex-row md:items-end md:justify-between'>
          <p className='hero-fade max-w-xl text-lg leading-relaxed text-white/85 sm:text-xl'>
            55,000+ followers and 10,000+ athletes. Stride is Bengaluru&apos;s most engaged running
            community, and its members show up every week.
          </p>

          <div className='hero-fade flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6'>
            <PartnerWithUsButton />
            <a
              href='#why-stride'
              className='inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white underline-offset-4 hover:underline'
            >
              See what a partnership gets you
              <ArrowDown size={16} aria-hidden='true' />
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
