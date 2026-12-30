'use client'

import { useRef } from 'react'
import { gsap, MOTION_OK, SplitText, useGSAP } from './gsap'
import { withSelectScript } from './select-script'

/**
 * Where on the screen a line tightens: from `start` to `end`, as ScrollTrigger
 * positions of the line's top edge.
 *
 * A phone gets its own setting. Its lines already fill the column, so spreading
 * them across the column moves each word by only a few pixels, and the bottom of
 * the screen sits under the tab bar. So on a phone the words spread to the edges
 * of the screen, start dim, and tighten higher up, where they can be seen.
 */
const WIDE = { start: 'top bottom', end: 'top 60%', fromOpacity: 1, ease: 'power2.out' } as const
const NARROW = { start: 'top 88%', end: 'top 38%', fromOpacity: 0.12, ease: 'power1.out' } as const
const NARROW_SCREEN = '(max-width: 767px)'
/** How close to the edge of a phone screen the spread words may sit. */
const NARROW_EDGE_PX = 6

/**
 * Made With GSAP 098, "Tightening word lines". Every line starts with its words
 * spread across the full width of the section, then tightens back to its
 * natural setting as it scrolls up the screen. The spread is set from JS, so
 * without motion (or without JS) the paragraph is simply there.
 */
export default function SelectManifesto({ text }: { text: string }) {
  const container = useRef<HTMLDivElement>(null)
  const paragraph = useRef<HTMLParagraphElement>(null)

  useGSAP(
    (_context, contextSafe) => {
      if (!contextSafe) return
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        let split: SplitText | undefined
        let tweens: gsap.core.Tween[] = []
        let builtWidth = 0

        const teardown = () => {
          tweens.forEach((tween) => {
            tween.scrollTrigger?.kill()
            tween.kill()
          })
          tweens = []
          split?.revert()
          split = undefined
        }

        const build = contextSafe(() => {
          const box = container.current
          const copy = paragraph.current
          if (!box || !copy) return

          teardown()
          builtWidth = window.innerWidth

          split = SplitText.create(copy, {
            type: 'lines, words',
            linesClass: 'line w-max',
            wordsClass: 'word will-change-transform',
          })

          const narrow = window.matchMedia(NARROW_SCREEN).matches
          const motion = narrow ? NARROW : WIDE
          const spreadLeft = narrow ? NARROW_EDGE_PX : box.getBoundingClientRect().left
          const spreadWidth = narrow ? window.innerWidth - NARROW_EDGE_PX * 2 : box.clientWidth

          split.lines.forEach((line) => {
            const words = Array.from(line.querySelectorAll<HTMLElement>('.word'))

            const totalWordsWidth = words.reduce(
              (acc, word) => acc + word.getBoundingClientRect().width,
              0,
            )
            const gaps = words.length - 1
            const freeSpace = Math.max(spreadWidth - totalWordsWidth, 0)
            const gapSize = gaps > 0 ? freeSpace / gaps : 0

            let targetLeft = 0

            words.forEach((word, index) => {
              const rect = word.getBoundingClientRect()
              const currentLeft = rect.left - spreadLeft
              gsap.set(word, { x: targetLeft - currentLeft, opacity: motion.fromOpacity })
              targetLeft += rect.width + (index < words.length - 1 ? gapSize : 0)
            })

            tweens.push(
              gsap.to(words, {
                x: 0,
                opacity: 1,
                ease: motion.ease,
                scrollTrigger: {
                  trigger: line,
                  start: motion.start,
                  end: motion.end,
                  scrub: 0.2,
                },
              }),
            )
          })
        })

        // Line breaks are only final once the display face has loaded, and they
        // change again whenever the width does.
        const onResize = () => {
          if (window.innerWidth !== builtWidth) build()
        }

        document.fonts.ready.then(build)
        window.addEventListener('resize', onResize)

        return () => {
          window.removeEventListener('resize', onResize)
          teardown()
        }
      })
    },
    { scope: container },
  )

  return (
    <section aria-label='What Stride Select is' className='px-6 pt-[22vh] pb-[10vh] md:px-[5vw] md:py-[38vh]'>
      <div ref={container}>
        <p
          ref={paragraph}
          className='mx-auto w-full font-libre text-[max(1.5rem,3vw)] leading-[1.4] text-white md:w-3/5'
        >
          {withSelectScript(text)}
        </p>
      </div>
    </section>
  )
}
