import { AdminPageHeader } from '@/components/admin/admin-ui'
import { RaceForm } from '@/components/admin/race-form'
import { createRaceAction } from '@/lib/actions/admin-races'
import { requireFullAdmin } from '@/lib/auth/admin-access'

export const metadata = { title: 'New Race — Admin' }

export default async function NewRacePage() {
  // ADMIN only. A LEAD reaching this route is redirected to check-in.
  await requireFullAdmin()

  return (
    <div>
      <AdminPageHeader title='New race' summary='Saved as a draft until you set the status to Published.' />
      <RaceForm action={createRaceAction} submitLabel='Create Race' />
    </div>
  )
}
