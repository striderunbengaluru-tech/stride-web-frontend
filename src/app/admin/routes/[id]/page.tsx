import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { AdminPageHeader } from '@/components/admin/admin-ui'
import { RouteBuilderLoader } from '@/components/admin/route-builder-loader'
import { requireFullAdmin } from '@/lib/auth/admin-access'
import { readNamedSavedRoute } from '@/lib/data/route-library'
import { savedRouteIdSchema } from '@/types/event-route'

type Props = { params: Promise<{ id: string }> }

export const metadata = { title: 'Edit route — Admin' }

export default async function EditRoutePage({ params }: Props) {
  await requireFullAdmin()
  const { id } = await params

  const parsed = savedRouteIdSchema.safeParse(id)
  const saved = parsed.success ? await readNamedSavedRoute(parsed.data) : null
  if (!saved) notFound()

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
        title='Edit route'
        summary={`${saved.name}. Changes here do not alter events that already use this route.`}
        action={back}
      />
      {/* Keyed by id: after a new route is created the editor moves here and must start from the saved copy. */}
      <RouteBuilderLoader
        key={id}
        target={{ kind: 'library', routeId: id, name: saved.name }}
        initialRoute={saved.route}
        savedRoutes={[]}
        savedRoutesMissing={false}
        canManageSavedRoutes
      />
    </div>
  )
}
