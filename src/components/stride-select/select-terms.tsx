import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import type { SelectTerm } from '@/app/stride-select/select-data'
import { withSelectScript } from './select-script'

const ICON_SIZE = 'mb-6 size-10 md:size-12'

const TERM_ICONS: Record<SelectTerm['id'], ReactNode> = {
  // The runner emoji, drained of its own colours and tinted to the page's gold
  // so it sits with the lock beside it. Decorative: the title says the same.
  runs: (
    <span
      aria-hidden='true'
      className={`${ICON_SIZE} flex items-center text-[2.5rem] leading-none [filter:grayscale(1)_sepia(1)_saturate(2.2)_brightness(1.05)] md:text-5xl`}
    >
      🏃
    </span>
  ),
  suspension: (
    <Lock aria-hidden='true' strokeWidth={1.25} className={`${ICON_SIZE} text-select-gold`} />
  ),
}

/** The two terms of membership, stated plainly. */
export default function SelectTerms({ terms }: { terms: SelectTerm[] }) {
  return (
    <section aria-labelledby='terms-title' className='px-6 py-[14vh] md:px-[5vw] md:py-[24vh]'>
      <h2
        id='terms-title'
        className='mb-[8vh] max-w-2xl font-libre text-xl leading-snug text-white/70 italic md:mb-[12vh] md:text-3xl'
      >
        Two terms. Both are simple.
      </h2>
      <dl className='grid gap-14 md:grid-cols-2 md:gap-[8vw]'>
        {terms.map((term) => {
          return (
            <div key={term.id} className='border-t border-select-gold/60 pt-6'>
              {TERM_ICONS[term.id]}
              <dt className='font-libre text-3xl leading-tight tracking-[-0.01em] text-white md:text-5xl'>
                {term.title}
              </dt>
              <dd className='mt-5 max-w-md text-lg leading-relaxed text-white/80'>{withSelectScript(term.body)}</dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}
