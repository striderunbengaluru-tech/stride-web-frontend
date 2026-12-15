'use client'

import { useState } from 'react'
import Image from 'next/image'
import clsx from 'clsx'
import type { PartnerCategory } from '@/app/partnerships/partners-data'
import PartnerWithUsButton from './partner-with-us-button'

type Props = {
  categories: PartnerCategory[]
}

const ALL_FILTER = 'all'
const OTHERS_FILTER = 'others'

export default function PartnerGrid({ categories }: Props) {
  const [activeFilter, setActiveFilter] = useState<string>(ALL_FILTER)

  const filters = [{ id: ALL_FILTER, label: 'All' }, ...categories.map(({ id, label }) => ({ id, label }))]

  const partners = categories
    .filter((category) => activeFilter === ALL_FILTER || category.id === activeFilter)
    .flatMap((category) => category.partners)

  const showMore = activeFilter === ALL_FILTER || activeFilter === OTHERS_FILTER

  return (
    <div>
      <div role='group' aria-label='Filter partners by category' className='mb-10 flex flex-wrap gap-2'>
        {filters.map((filter) => (
          <button
            key={filter.id}
            type='button'
            aria-pressed={activeFilter === filter.id}
            onClick={() => setActiveFilter(filter.id)}
            className={clsx(
              'min-h-11 rounded-md border px-4 text-sm font-semibold transition-colors duration-150',
              activeFilter === filter.id
                ? 'border-stride-yellow-accent bg-stride-yellow-accent text-copy-black'
                : 'border-white/25 text-white hover:border-white/60',
            )}
          >
            {filter.label}
          </button>
        ))}
      </div>

      <ul className='grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'>
        {partners.map((partner) => (
          <li key={partner.id}>
            <div
              className={clsx(
                'flex aspect-[3/2] items-center justify-center rounded-lg bg-white',
                partner.largeLogo ? 'p-2' : 'p-5',
              )}
            >
              {partner.logoUrl ? (
                <Image
                  src={partner.logoUrl}
                  alt=''
                  width={200}
                  height={80}
                  sizes='(max-width: 640px) 40vw, 200px'
                  className={clsx(
                    'object-contain',
                    partner.largeLogo ? 'h-full w-full' : 'h-auto max-h-full w-auto max-w-full',
                  )}
                />
              ) : (
                <span className='text-2xl font-bold text-stride-purple-primary'>
                  {partner.name.charAt(0)}
                </span>
              )}
            </div>
            <p className='mt-2 line-clamp-1 text-sm text-white/80'>{partner.name}</p>
          </li>
        ))}

        {showMore && (
          <li>
            <div className='flex aspect-[3/2] items-center justify-center rounded-lg border border-dashed border-white/30'>
              <span className='font-libre text-4xl font-bold text-white'>+20</span>
            </div>
            <p className='mt-2 text-sm text-white/80'>more brands</p>
          </li>
        )}

        <li>
          <PartnerWithUsButton
            label='Your brand here'
            showIcon={false}
            className='flex aspect-[3/2] w-full items-center justify-center rounded-lg border border-dashed border-stride-yellow-accent/60 px-3 text-center text-base font-bold text-stride-yellow-accent transition-colors duration-150 hover:bg-stride-yellow-accent hover:text-copy-black'
          />
          <p className='mt-2 text-sm text-white/80'>Start a partnership</p>
        </li>
      </ul>
    </div>
  )
}
