import { updateTag } from 'next/cache'
import { adminClient } from '@/lib/supabase/admin'
import { eventTag } from '@/lib/data/events'
import { eventRouteTag } from '@/lib/data/event-route'

/**
 * Drops the cached copies of an event's route and of its public page, so a
 * saved, replaced or removed route shows at once. Only for server actions that
 * have already checked the caller may manage the event.
 */
export async function purgeEventRoute(eventId: string): Promise<void> {
  updateTag(eventRouteTag(eventId))
  const { data } = await adminClient.from('events').select('slug').eq('id', eventId).maybeSingle()
  const slug = data?.slug as string | undefined
  if (slug) updateTag(eventTag(slug))
}
