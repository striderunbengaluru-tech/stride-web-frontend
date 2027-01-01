import { AdminPageHeader } from '@/components/admin/admin-ui'
import { notFound } from 'next/navigation'
import { adminClient } from '@/lib/supabase/admin'
import { EventForm } from '@/components/admin/event-form'
import { EventRouteCard } from '@/components/admin/event-route-card'
import { readEventRoute } from '@/lib/data/event-route'
import { updateEventAction } from '@/lib/actions/admin'
import { utcIsoToIstLocal } from '@/lib/utils/ist'
import { requireEventsAccess } from '@/lib/auth/admin-access'
import { canManageEvent } from '@/lib/auth/event-access'
import { listEventCoupons } from '@/lib/events/coupon-lookup'
import { getSpotHolds } from '@/lib/events/spot-holds'

type Props = { params: Promise<{ id: string }> }

export const metadata = { title: 'Edit Event — Admin' }

export default async function EditEventPage({ params }: Props){
  // ADMIN, or a STRIDE_LEAD on a stride-lead-created event. The ownership check runs before
  // anything else is read, so a lead who types an admin event's URL gets a 404
  // and never receives its coupons, registrations or form data.
  const { role } = await requireEventsAccess()

  const { id } = await params

  const { data: owner } = await adminClient
    .from('events')
    .select('owner_role')
    .eq('id', id)
    .maybeSingle()
  if (!owner || !canManageEvent(role, owner.owner_role as string | null)) notFound()

  // Applications still awaiting a decision, so the form can warn before an
  // admin switches invite-only off and assumes they were cancelled.
  const [{ data: event }, { count: pendingApplications }, coupons, spotHolds, { route }] = await Promise.all([
    adminClient
      .from('events')
      .select('*')
      .eq('id', id)
      .single(),
    adminClient
      .from('event_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', id)
      .eq('status', 'APPLIED'),
    // Read here rather than in the form: the codes are secret, and this is a
    // server component, so they only ever cross to the client for staff who
    // passed the ownership check above.
    listEventCoupons(id),
    // Package ids per registration holding a spot, so the form can take spots
    // sold by a package the admin deletes off what the rest may share.
    getSpotHolds(id),
    readEventRoute(id),
  ])

  if (!event) notFound()

  const action = updateEventAction.bind(null, id)

  return (
    <div>
      <AdminPageHeader title='Edit event' summary='Changes apply as soon as you save.' />
      <EventRouteCard eventId={id} distanceM={route?.distanceM ?? null} />
      <EventForm
        action={action}
        submitLabel='Save Changes'
        pendingApplications={pendingApplications ?? 0}
        eventId={id}
        coupons={coupons}
        spotHolds={spotHolds}
        defaultValues={{
          name: event.name ?? undefined,
          subtitle: event.subtitle ?? undefined,
          details: event.details ?? undefined,
          location: event.location ?? undefined,
          locationUrl: event.location_url ?? undefined,
          postRunLocation: event.post_run_location ?? undefined,
          postRunLocationUrl: event.post_run_location_url ?? undefined,
          stravaRouteUrl: event.strava_route_url ?? undefined,
          eventDate: utcIsoToIstLocal(event.event_date),
          endDate: utcIsoToIstLocal(event.end_date),
          capacity: event.capacity ?? undefined,
          priceRupees: event.price_paise / 100,
          showSpotsLeft: event.show_spots_left ?? false,
          isTestEvent: event.is_test_event ?? false,
          isSlayEvent: event.is_slay_event ?? false,
          inviteOnly: event.invite_only ?? false,
          registrationsClosed: event.registrations_closed ?? false,
          confirmationEmailEnabled: event.confirmation_email_enabled ?? false,
          couponsEnabled: event.coupons_enabled ?? false,
          status: (event.status as 'DRAFT' | 'PUBLISHED' | 'CANCELLED') ?? 'DRAFT',
          confirmationText: event.confirmation_text ?? undefined,
          termsText: event.terms_and_conditions ?? undefined,
          termsPrechecked: event.terms_prechecked ?? true,
          bannerImages: event.banner_images ?? '[]',
          additionalFields: event.additional_fields ?? '[]',
          packages: event.packages ?? '[]',
          packagesEnabled: event.packages_enabled ?? false,
          packagesMultiSelect: event.packages_multi_select ?? false,
          packagesProgressive: event.packages_progressive ?? false,
          distanceKm: event.distance_km ?? undefined,
          difficulty: event.difficulty ?? undefined,
        }}
      />
    </div>
  )
}
