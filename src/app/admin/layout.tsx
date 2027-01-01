import { Suspense } from 'react'
import { AdminNav } from '@/components/admin/admin-nav'
import { AdminSaveToast } from '@/components/admin/admin-save-toast'
import { requirePortalAccess } from '@/lib/auth/admin-access'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // ADMIN or a lead role. This gate decides who may see the portal shell — it cannot
  // decide what they may do inside it, because a layout has no idea which route
  // rendered beneath it. Every page therefore states its own requirement:
  // requireFullAdmin() on all of them except check-in.
  const { role, actorName } = await requirePortalAccess()

  return (
    <div className='min-h-screen bg-stride-purple-primary'>
      {/* Glassmorphic backdrop strip — fills the gap between the floating main navbar
          and the sticky admin nav so page content never bleeds through behind them.
          Sits below both navbars (z-30 < admin nav z-40 < main navbar z-50). */}
      <div className='fixed top-0 left-0 right-0 h-28 z-30 bg-stride-purple-primary/75 backdrop-blur-xl border-b border-white/8 pointer-events-none' aria-hidden='true' />

      {/* pt-28 clears the fixed main site navbar (top-4 + min-h-[60px] = 76px, +36px margin) */}
      {/* Sidebar beside the content from md up; on mobile the nav is a top bar. */}
      <div className='pt-28 md:flex'>
        <AdminNav role={role} name={actorName} />
        <div className='flex-1 min-w-0'>
          {/* Success toast after an event or race save redirect */}
          <Suspense fallback={null}>
            <AdminSaveToast />
          </Suspense>
          <main className='w-full px-4 sm:px-6 py-8'>
            {children}
          </main>
        </div>
      </div>
    </div>
  )
}
