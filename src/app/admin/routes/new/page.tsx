import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { AdminPageHeader } from '@/components/admin/admin-ui'
import { RouteBuilderLoader } from '@/components/admin/route-builder-loader'
import { requireFullAdmin } from '@/lib/auth/admin-access'

export const metadata = { title: 'New route — Admin' }

export default async function NewRoutePage() {
  await requireFullAdmin()

  const back = (
    <Link
      href='/admin/routes'
      className='inline-flex min-h-11 items-center gap-1.5 rounded-md border border-white/15 px-3.5 text-sm text-white/80 transition-colors hover:bg-white/6 hover:text-white md:min-h-9'
    >
      <ArrowLeft size={15} aria-hidden='true' />All routes
    </Link>
  )

  return (
    <div>
      <AdminPageHeader
        title='New route'
        summary='Draw a route and name it. It is saved on its own, ready to add to any event later.'
        action={back}
      />
      <RouteBuilderLoader
        target={{ kind: 'library', routeId: null, name: '' }}
        initialRoute={null}
        savedRoutes={[]}
        savedRoutesMissing={false}
        canManageSavedRoutes
      />
    </div>
  )
}
