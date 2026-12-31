'use client'

import { useRef } from 'react'
import { gsap, MOTION_OK, useGSAP } from './gsap'
import { SELECT_PEN_STROKES, SELECT_PEN_WIDTH } from './select-pen-path'

/** How far the title lifts, as a share of its own height, while it fades out on scroll. */
const EXIT_LIFT_PERCENT = -18

// "Select" is drawn in an SVG so it can be revealed the way a pen writes it:
// the word sits behind a mask, and the mask is a set of strokes along the
// centreline of the letters, drawn in writing order. The numbers here must
// match the ones the pen path was traced at.
const WORD_BOX = { width: 680, height: 320, baseline: 224, fontSize: 250 } as const

const WORD_TEXT = {
  x: WORD_BOX.width / 2,
  y: WORD_BOX.baseline,
  textAnchor: 'middle',
  fill: 'url(#select-foil-fill)',
  fontSize: WORD_BOX.fontSize,
  className: 'font-corinthia',
} as const

/**
 * The word, with two no-break spaces on each side. They are the second guard
 * against the cut "t" described below: they widen the text's own box past the
 * tail of the "t" and the swash of the "S". The spaces are equal on both sides
 * and the word is anchored at its middle, so it does not move.
 */
const WORD = '\u00A0\u00A0Select\u00A0\u00A0'

/**
 * An unpainted rectangle the size of the whole drawing, placed beside the word
 * in every group that is masked or faded. Safari sizes the layer for a masked
 * or fading element from its box, and the box of a line of text stops where
 * the last letter's advance does. A script face swings past that, so without
 * this the tail of the "t" was cut off straight. The rectangle makes the box
 * big enough for the whole word.
 */
const WORD_ROOM = {
  x: -WORD_BOX.width / 4,
  y: -WORD_BOX.height / 4,
  width: WORD_BOX.width * 1.5,
  height: WORD_BOX.height * 1.5,
  className: 'fill-transparent',
} as const

/**
 * The word "Select" in the script face, with the gold foil fill, revealed by the
 * `select-write-pen` strokes in globals.css. Decorative: the h1 carries the name.
 *
 * The word is drawn twice. The first copy is the one being written. The second,
 * `select-write-final`, is the plain word with no mask, faded in once the
 * writing is done. Phones do not always repaint a mask whose strokes animate,
 * which left the word with pieces missing; the plain copy makes the finished
 * word certain whatever the mask did.
 */
function HandwrittenSelect() {
  return (
    <svg
      viewBox={`0 0 ${WORD_BOX.width} ${WORD_BOX.height}`}
      className='-mt-[11%] block w-[min(94vw,52svh)] overflow-visible md:-mt-[7%] md:w-[min(46vw,78svh)]'
    >
      <defs>
        <linearGradient id='select-foil-fill' x1='0' y1='0' x2='0.12' y2='1'>
          <stop offset='0' className='[stop-color:var(--color-select-gold-light)]' />
          <stop offset='0.26' className='[stop-color:var(--color-select-gold)]' />
          <stop offset='0.46' className='[stop-color:var(--color-select-gold-deep)]' />
          <stop offset='0.55' className='[stop-color:var(--color-select-gold-light)]' />
          <stop offset='0.72' className='[stop-color:var(--color-select-gold)]' />
          <stop offset='1' className='[stop-color:var(--color-select-gold-deep)]' />
        </linearGradient>
        <mask
          id='select-write-mask'
          maskUnits='userSpaceOnUse'
          x={-WORD_BOX.width / 2}
          y={-WORD_BOX.height}
          width={WORD_BOX.width * 2}
          height={WORD_BOX.height * 3}
        >
          {SELECT_PEN_STROKES.map((stroke) => (
            <path
              key={stroke.beat}
              d={stroke.d}
              pathLength={1}
              fill='none'
              strokeWidth={SELECT_PEN_WIDTH}
              strokeLinecap='round'
              strokeLinejoin='round'
              className={`select-write-pen stroke-white ${stroke.beat}`}
            />
          ))}
        </mask>
      </defs>
      <g mask='url(#select-write-mask)'>
        <rect {...WORD_ROOM} />
        <text {...WORD_TEXT}>{WORD}</text>
      </g>
      <g className='select-write-final'>
        <rect {...WORD_ROOM} />
        <text {...WORD_TEXT}>{WORD}</text>
      </g>
    </svg>
  )
}

/**
 * The hero. "Stride" in the serif over "Select" in the script, stacked at every
 * width.
 *
 * The page reveal is plain CSS (the `select-intro-*` classes in globals.css):
 * black, then the dust, then "Stride" rises into focus, "Select" is written by
 * hand, the two lines of copy fade in, and the button comes last.
 * CSS starts at first paint, so the sequence never waits on hydration.
 *
 * GSAP only handles the way out: the hero pins and its contents fade as the
 * page scrolls. That runs on wrappers, never on the elements the CSS animates,
 * because a filling CSS animation wins over the inline styles GSAP writes.
 */
export default function SelectHero() {
  const pinHeight = useRef<HTMLDivElement>(null)
  const container = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: pinHeight.current,
            start: 'top top',
            end: 'bottom bottom',
            pin: container.current,
            scrub: true,
          },
        })

        tl.to('.hero-title', { yPercent: EXIT_LIFT_PERCENT, autoAlpha: 0, ease: 'power2.in' }, 0)
        tl.to('.hero-fade', { autoAlpha: 0, ease: 'none', duration: 0.3 }, 0)
      })
    },
    { scope: pinHeight },
  )

  return (
    <div ref={pinHeight} className='relative motion-safe:h-[170vh]'>
      <section ref={container} className='relative h-svh'>
        <div className='flex h-full flex-col items-center justify-center gap-[5svh] pb-[22svh] md:pb-[10svh]'>
          <h1 aria-label='Stride Select' className='hero-title'>
            <span aria-hidden='true' className='select-emboss flex flex-col items-center'>
              <span className='select-intro-serif select-foil block font-libre text-[min(30vw,20svh)] leading-[0.9] tracking-[-0.03em] md:text-[min(13vw,22svh)]'>
                Stride
              </span>
              <HandwrittenSelect />
            </span>
          </h1>

          <div className='hero-fade'>
            <a
              href='#waitlist'
              className='select-intro-cta select-shimmer relative inline-flex min-h-14 items-center justify-center overflow-hidden border border-select-gold bg-transparent px-10 text-base font-semibold tracking-wide text-select-gold-light transition-colors duration-200 hover:bg-select-gold/15 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-select-gold-light'
            >
              Join the waitlist
            </a>
          </div>
        </div>

        <div className='hero-fade absolute inset-x-6 bottom-28 flex flex-col gap-3 text-base leading-snug text-white/80 md:inset-x-[5vw] md:bottom-10 md:flex-row md:items-end md:justify-between md:text-lg'>
          <p className='select-intro-copy max-w-xs font-libre text-xl text-white italic md:text-2xl'>
            For the members who keep showing up.
          </p>
          <p className='select-intro-copy max-w-xs md:text-right'>
            The loyalty programme of Stride Run Club.
          </p>
        </div>
      </section>
    </div>
  )
}
