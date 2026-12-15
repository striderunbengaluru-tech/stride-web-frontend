import Image from 'next/image'
import { Play } from 'lucide-react'

export type Reel = {
  url: string
  title: string
  thumbnailUrl: string
  logoUrl: string
  partnerHandle: string
}

type Props = {
  reels: Reel[]
}

/**
 * The partnership reels as one strip of portrait posters: a swipeable row on
 * phones, all five side by side from `md` up. Hovering one dims the others.
 */
export default function ReelsStrip({ reels }: Props) {
  return (
    <ul className='reels-strip flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2 scrollbar-hide md:grid md:grid-cols-5 md:overflow-visible md:px-0 md:pb-0'>
      {reels.map((reel) => (
        <li key={reel.url} className='w-[72vw] shrink-0 snap-center sm:w-[44vw] md:w-auto'>
          <a
            href={reel.url}
            target='_blank'
            rel='noopener noreferrer'
            className='group relative block aspect-[9/16] overflow-hidden rounded-lg bg-copy-black transition-opacity duration-300 ease-out focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-stride-yellow-accent md:[.reels-strip:hover_&:not(:hover)]:opacity-45'
          >
            <Image
              src={reel.thumbnailUrl}
              alt=''
              fill
              sizes='(max-width: 640px) 72vw, (max-width: 768px) 44vw, 20vw'
              className='object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none'
            />
            <div className='absolute inset-x-0 bottom-0 h-2/3 bg-linear-to-t from-copy-black via-copy-black/70 to-transparent' />

            <div className='absolute inset-x-0 bottom-0 p-4 lg:p-5'>
              <div className='mb-3 flex items-center gap-2'>
                <Image
                  src={reel.logoUrl}
                  alt=''
                  width={72}
                  height={24}
                  sizes='72px'
                  className='h-5 w-auto max-w-16 object-contain brightness-0 invert'
                />
                <span className='truncate text-xs font-semibold text-white/80'>{reel.partnerHandle}</span>
              </div>
              <p className='mb-4 line-clamp-3 font-libre text-base font-bold leading-snug text-white lg:text-lg'>
                {reel.title}
              </p>
              <span className='inline-flex items-center gap-2 text-sm font-semibold text-stride-yellow-accent'>
                <Play size={12} className='fill-current' aria-hidden='true' />
                Watch on Instagram
                <span className='sr-only'> (opens in a new tab)</span>
              </span>
            </div>
          </a>
        </li>
      ))}
    </ul>
  )
}
