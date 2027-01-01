import Image from 'next/image'
import Link from 'next/link'
import clsx from 'clsx'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { DashboardCharts } from '@/components/admin/dashboard-charts'
import { CLUB_BRAND } from '@/components/admin/club-brand'
import type { ClubDashboardData, RateCard } from '@/lib/admin/club-dashboard'

const CARD = 'flex min-w-0 flex-col gap-2 p-4 sm:p-5'
const CARD_LABEL = 'text-xs text-white/50'
const CARD_VALUE = 'font-mono text-3xl font-semibold leading-none tracking-tight tabular-nums text-white'
const CARD_DETAIL = 'line-clamp-2 text-xs leading-snug text-white/45'

/** The move against the period before, in percentage points. */
function Change({ points, against }: { points: number | null; against: string }) {
  if (points === null) {
    return <span className='text-xs text-white/35'>No earlier period to compare</span>
  }
  const Icon = points > 0 ? ArrowUpRight : points < 0 ? ArrowDownRight : Minus
  const tone = points > 0 ? 'text-emerald-300' : points < 0 ? 'text-red-300' : 'text-white/55'
  const word = points > 0 ? 'Up' : points < 0 ? 'Down' : 'No change,'
  return (
    <span className='flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs'>
      <span className={clsx('inline-flex items-center gap-1 whitespace-nowrap font-medium', tone)}>
        <Icon size={14} aria-hidden='true' />
        <span className='sr-only'>{word}</span>
        <span className='font-mono tabular-nums'>{points > 0 ? '+' : ''}{points} pts</span>
      </span>
      <span className='whitespace-nowrap text-white/40'>vs {against}</span>
    </span>
  )
}

function CountCard({ label, value, detail, href }: { label: string; value: number; detail: string; href: string }) {
  return (
    <Link href={href} className={clsx(CARD, 'transition-colors hover:bg-white/4 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stride-yellow-accent/40')}>
      <p className={CARD_LABEL}>{label}</p>
      <p className={CARD_VALUE}>{value.toLocaleString('en-IN')}</p>
      <p className={CARD_DETAIL}>{detail}</p>
    </Link>
  )
}

function RateCardView({ label, card, against }: { label: string; card: RateCard; against: string }) {
  return (
    <div className={CARD}>
      <p className={CARD_LABEL}>{label}</p>
      <p className={CARD_VALUE}>{card.value === null ? 'n/a' : `${card.value}%`}</p>
      <Change points={card.change} against={against} />
      <p className={CARD_DETAIL}>{card.detail}</p>
    </div>
  )
}

export function ClubDashboard({ data }: { data: ClubDashboardData }) {
  const brand = CLUB_BRAND[data.club]

  return (
    <div>
      <header className='mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between'>
        <div className='flex items-center gap-4'>
          <Image
            src={brand.wordmark.src}
            alt=''
            width={brand.wordmark.width}
            height={brand.wordmark.height}
            className='h-10 w-auto shrink-0 object-contain'
            priority
          />
          <div className='min-w-0 border-l border-white/15 pl-4'>
            <h1 className='font-figtree text-xl font-semibold leading-tight text-white'>{brand.name} dashboard</h1>
            <p className='mt-0.5 text-xs text-white/45'>{brand.scope}</p>
          </div>
        </div>
        <p className='rounded-md border border-white/10 bg-white/3 px-3 py-2 text-xs leading-snug text-white/60'>
          Rates are per half-month (1st to 15th, 16th to month end).
          <span className='block text-white'>Showing {data.periodLabel}</span>
        </p>
      </header>

      <div className='grid grid-cols-1 divide-y divide-white/10 overflow-hidden rounded-lg border border-white/10 bg-white/3 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x'>
        <CountCard label='Total events' value={data.events} detail={`${brand.name} events, test events excluded`} href='/admin/events' />
        <div className='sm:border-l sm:border-white/10 lg:border-l-0'>
          <CountCard label='Total runners' value={data.runners} detail={`People with a confirmed ${brand.name} sign-up`} href='/admin/users' />
        </div>
        <div className='sm:border-t sm:border-white/10 lg:border-t-0'>
          <RateCardView label='Participation rate' card={data.participation} against={data.previousPeriodLabel} />
        </div>
        <div className='sm:border-l sm:border-t sm:border-white/10 lg:border-l-0 lg:border-t-0'>
          <RateCardView label='Return rate' card={data.returnRate} against={data.previousPeriodLabel} />
        </div>
      </div>

      <DashboardCharts
        trend={data.trend}
        weeklyRegistrations={data.weeklyRegistrations}
        genderDistribution={data.genderDistribution}
        ageDistribution={data.ageDistribution}
      />
    </div>
  )
}
