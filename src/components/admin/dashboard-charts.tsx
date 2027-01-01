'use client'

import {
  BarChart,
  Bar,
  CartesianGrid,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import type { ClubDashboardData } from '@/lib/admin/club-dashboard'

type Props = Pick<ClubDashboardData, 'trend' | 'weeklyRegistrations' | 'genderDistribution' | 'ageDistribution'>

// Chart libraries take colour values, not class names, so the two series
// colours are the brand tokens' values spelled out once here.
const ACCENT = '#E1D03F'
const SECOND_SERIES = '#7dd3fc' // sky-300
const AXIS = 'rgba(255,255,255,0.35)'
const GRID = 'rgba(255,255,255,0.07)'
const HOVER = 'rgba(255,255,255,0.06)'

const GENDER_BAR: Record<Props['genderDistribution'][number]['key'], string> = {
  MALE: 'bg-sky-400',
  FEMALE: 'bg-pink-400',
  OTHER: 'bg-purple-400',
  PREFER_NOT_TO_SAY: 'bg-white/30',
}

const AXIS_TICK = { fill: AXIS, fontSize: 11 }

// Charts are drawn at once (isAnimationActive={false}): the entrance animation
// stalls when the tab is in the background and leaves the lines undrawn.

/** A flat panel: a title row over a hairline, then the chart. */
function Panel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className='rounded-lg border border-white/10 bg-white/3'>
      <header className='flex items-baseline justify-between gap-3 border-b border-white/10 px-4 py-3'>
        <h2 className='font-figtree text-sm font-medium text-white'>{title}</h2>
        {note && <p className='line-clamp-1 text-xs text-white/45'>{note}</p>}
      </header>
      <div className='p-4'>{children}</div>
    </section>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className='flex h-44 items-center justify-center text-sm text-white/30'>{children}</p>
}

type TooltipEntry = { name: string; value: number | null; color: string }

function ChartTooltip({ active, payload, label, unit = '' }: {
  active?: boolean
  payload?: TooltipEntry[]
  label?: string
  unit?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className='rounded-md border border-white/15 bg-stride-purple-primary px-3 py-2 text-xs shadow-xl'>
      {label && <p className='mb-1 text-white/50'>{label}</p>}
      {payload.map(entry => (
        <p key={entry.name} className='flex items-center gap-2 text-white/80'>
          <span className='size-2 shrink-0 rounded-full' style={{ backgroundColor: entry.color }} aria-hidden='true' />
          {entry.name}
          <span className='ml-auto pl-3 font-mono font-semibold tabular-nums text-white'>
            {entry.value === null ? 'n/a' : `${entry.value}${unit}`}
          </span>
        </p>
      ))}
    </div>
  )
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className='mb-3 flex flex-wrap gap-x-4 gap-y-1'>
      {items.map(item => (
        <li key={item.label} className='flex items-center gap-1.5 text-xs text-white/60'>
          <span className='size-2 rounded-full' style={{ backgroundColor: item.color }} aria-hidden='true' />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

export function DashboardCharts({ trend, weeklyRegistrations, genderDistribution, ageDistribution }: Props) {
  const genderTotal = genderDistribution.reduce((sum, g) => sum + g.value, 0)
  const ageTotal = ageDistribution.reduce((sum, a) => sum + a.count, 0)
  const hasTrend = trend.some(t => t.participation !== null || t.returnRate !== null)

  return (
    <div className='mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2'>
      <div className='lg:col-span-2'>
        <Panel title='Participation and return rate' note='Per half-month, last 6 finished periods'>
          {!hasTrend ? (
            <Empty>No finished runs in these periods yet</Empty>
          ) : (
            <>
              <Legend items={[{ label: 'Participation rate', color: ACCENT }, { label: 'Return rate', color: SECOND_SERIES }]} />
              <ResponsiveContainer width='100%' height={220}>
                <LineChart data={trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey='period' tick={AXIS_TICK} axisLine={false} tickLine={false} interval='preserveStartEnd' />
                  <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={40} domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} />
                  <Tooltip content={<ChartTooltip unit='%' />} cursor={{ stroke: GRID }} />
                  <Line isAnimationActive={false} type='monotone' dataKey='participation' name='Participation rate' stroke={ACCENT} strokeWidth={2} dot={{ r: 3, fill: ACCENT, strokeWidth: 0 }} activeDot={{ r: 5 }} connectNulls />
                  <Line isAnimationActive={false} type='monotone' dataKey='returnRate' name='Return rate' stroke={SECOND_SERIES} strokeWidth={2} dot={{ r: 3, fill: SECOND_SERIES, strokeWidth: 0 }} activeDot={{ r: 5 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </>
          )}
        </Panel>
      </div>

      <Panel title='Registrations' note='Confirmed, last 8 weeks'>
        {weeklyRegistrations.every(w => w.registrations === 0) ? (
          <Empty>No registrations in the last 8 weeks</Empty>
        ) : (
          <ResponsiveContainer width='100%' height={200}>
            <BarChart data={weeklyRegistrations} barSize={18} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey='week' tick={AXIS_TICK} axisLine={false} tickLine={false} />
              <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} width={32} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: HOVER }} />
              <Bar isAnimationActive={false} dataKey='registrations' name='Registrations' fill={ACCENT} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Panel>

      <Panel title='Runners by age group' note={ageTotal > 0 ? `${ageTotal.toLocaleString('en-IN')} with a date of birth` : undefined}>
        {ageTotal === 0 ? (
          <Empty>No age data yet</Empty>
        ) : (
          <ResponsiveContainer width='100%' height={200}>
            <BarChart data={ageDistribution} barSize={30} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey='bucket' tick={AXIS_TICK} axisLine={false} tickLine={false} />
              <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} width={32} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: HOVER }} />
              <Bar isAnimationActive={false} dataKey='count' name='Runners' fill={ACCENT} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Panel>

      <div className='lg:col-span-2'>
        <Panel title='Check-ins by gender' note={genderTotal > 0 ? `${genderTotal.toLocaleString('en-IN')} check-ins` : undefined}>
          {genderTotal === 0 ? (
            <Empty>No check-ins yet</Empty>
          ) : (
            <ul className='grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2'>
              {genderDistribution.map(slice => {
                const share = Math.round((slice.value / genderTotal) * 100)
                return (
                  <li key={slice.key}>
                    <div className='mb-1.5 flex items-center justify-between text-xs'>
                      <span className='text-white/70'>{slice.label}</span>
                      <span className='font-mono tabular-nums text-white/45'>
                        <span className='font-semibold text-white'>{slice.value.toLocaleString('en-IN')}</span> · {share}%
                      </span>
                    </div>
                    <div className='h-1.5 overflow-hidden rounded-full bg-white/8'>
                      {/* A data-driven width has no utility class to stand in for it. */}
                      <div className={`h-full rounded-full ${GENDER_BAR[slice.key]}`} style={{ width: `${share}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  )
}
