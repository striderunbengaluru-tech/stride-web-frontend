'use client'

import dynamic from 'next/dynamic'
import type { RouteBuilderProps } from '@/components/admin/route-builder'

// The map library is about 1 MB and needs the browser: load it only on this
// page, and only on the client.
const RouteBuilder = dynamic(() => import('@/components/admin/route-builder').then(m => m.RouteBuilder), {
  ssr: false,
  loading: () => <div className='h-[52dvh] min-h-80 animate-pulse sm:h-[60vh] sm:min-h-96 rounded-lg border border-white/10 bg-white/3' />,
})

export function RouteBuilderLoader(props: RouteBuilderProps) {
  return <RouteBuilder {...props} />
}
