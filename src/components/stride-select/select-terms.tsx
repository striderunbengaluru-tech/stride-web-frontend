import { CalendarDays, Lock, type LucideIcon } from 'lucide-react'
import type { SelectTerm } from '@/app/stride-select/select-data'
import { withSelectScript } from './select-script'

const TERM_ICONS: Record<SelectTerm['id'], LucideIcon> = {
  runs: CalendarDays,
  suspension: Lock,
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
          const Icon = TERM_ICONS[term.id]
          return (
            <div key={term.id} className='border-t border-select-gold/60 pt-6'>
              <Icon aria-hidden='true' strokeWidth={1.25} className='mb-6 size-10 text-select-gold md:size-12' />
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
