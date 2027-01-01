import { AdminPageHeader } from '@/components/admin/admin-ui'
import { EventForm } from '@/components/admin/event-form'
import { EventRouteCard } from '@/components/admin/event-route-card'
import { createEventAction } from '@/lib/actions/admin'
import { requireEventsAccess } from '@/lib/auth/admin-access'

export const metadata = { title: 'New Event — Admin' }

export default async function NewEventPage(){
  // ADMIN or STRIDE_LEAD. createEventAction stamps the creator's role as owner_role,
  // which is what makes a lead's event manageable by other leads.
  await requireEventsAccess()

  return (
    <div>
      <AdminPageHeader title='New event' summary='Saved as a draft until you set the status to Published.' />
      <EventRouteCard eventId={null} distanceM={null} />
      {/* Rejections (duplicate slug, validation) come back through
          useActionState inside EventForm rather than a ?slug_error redirect, so
          there is no searchParams plumbing here any more — and a rejected save
          no longer discards the admin's unsaved markdown and banner uploads. */}
      <EventForm
        action={createEventAction}
        submitLabel='Create Event'
      />
    </div>
  )
}
