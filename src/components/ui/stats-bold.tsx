import Image from 'next/image'

export type BoldStat = {
  value: string
  label: string
}

type Props = {
  /** The headline figure, set largest, with a sentence and a photo beside it. */
  lead: BoldStat & { body: string; image: { src: string; alt: string } }
  stats: BoldStat[]
  ariaLabel: string
}

export function BoldStats({ lead, stats, ariaLabel }: Props) {
  return (
    <section aria-label={ariaLabel} className='flex flex-col justify-center'>
      <div className='mx-auto flex w-full max-w-7xl flex-col gap-14 px-6 py-20 md:gap-20 md:py-28'>
        <div className='items-center justify-between gap-8 border-b border-white/20 pb-8 md:flex'>
          <div className='flex flex-col items-baseline gap-4 md:flex-row md:gap-6'>
            <span className='shrink-0 font-libre text-8xl font-bold leading-none tracking-tighter text-white lg:text-9xl'>
              {lead.value}
            </span>
            <div className='max-w-xs'>
              <h3 className='text-xl font-semibold tracking-tight text-white'>{lead.label}</h3>
              <p className='mt-1 text-base text-pretty text-white/75'>{lead.body}</p>
            </div>
          </div>
          <Image
            src={lead.image.src}
            alt={lead.image.alt}
            width={768}
            height={416}
            sizes='(max-width: 640px) 100vw, 384px'
            className='mt-8 h-52 w-full shrink-0 rounded-lg object-cover sm:w-96 md:mt-0'
          />
        </div>

        <dl className='grid grid-cols-2 gap-x-5 gap-y-10 md:flex md:items-center md:justify-between'>
          {stats.map(({ value, label }) => (
            <div key={label} className='flex flex-col-reverse justify-end'>
              <dt className='text-xs font-semibold uppercase tracking-widest text-white/75'>
                {label}
              </dt>
              <dd className='mb-2 font-libre text-5xl font-bold leading-none tracking-tighter text-white md:text-6xl'>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

export default BoldStats
