'use client'

import dynamic from 'next/dynamic'
import type { RunNavigatorProps } from '@/components/events/run-navigator'

// The map library is about 1 MB and needs the browser: it loads only here, and
// only on the client, so the event page itself never pays for it.
const RunNavigator = dynamic(() => import('@/components/events/run-navigator').then(m => m.RunNavigator), {
  ssr: false,
  loading: () => <div className='fixed inset-0 z-60 animate-pulse bg-stride-purple-primary' />,
})

export function RunNavigatorLoader(props: RunNavigatorProps) {
  return <RunNavigator {...props} />
}
