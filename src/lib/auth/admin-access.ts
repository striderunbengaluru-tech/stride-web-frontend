import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { ROLES, isPortalRole, isEventRole, LEAD_HOME, type Role } from '@/types/auth'

/**
 * The two gates every admin surface goes through.
 *
 * The levels of access to the portal, and it matters that they stay explicit
 * rather than being re-derived page by page:
 *
 *   requirePortalAccess()  ADMIN, STRIDE_LEAD or CHECKIN_LEAD — the portal
 *                          shell, and check-in
 *   requireEventsAccess()  ADMIN or STRIDE_LEAD — the Events pages; a stride
 *                          lead then sees only stride-lead-created events
 *                          (lib/auth/event-access.ts)
 *   requireFullAdmin()     ADMIN only — everything else
 *
 * A STRIDE_LEAD is run staff: they check athletes in and run lead-created
 * events. A CHECKIN_LEAD only checks athletes in. Neither is a junior admin, so
 * a page that forgets to call the right guard must fail closed. That is why `requireFullAdmin` is a positive assertion each
 * page makes for itself rather than something the layout infers — the layout
 * cannot see which route rendered beneath it, and a shared parent gate that
 * silently admits two different roles is exactly how a portal grows a hole.
 *
 * Role is always read fresh from the database. JWT claims can be stale after a
 * grant or revoke, and a revoked lead must lose access on their next request,
 * not whenever their token happens to refresh.
 */

export type PortalViewer = {
  userId: string
  role: Role
  /** Display name for audit trails, matching requireAdmin()'s actorName. */
  actorName: string
}

async function readViewer(): Promise<PortalViewer | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: row } = await adminClient
    .from('users')
    .select('role, full_name, username')
    .eq('id', user.id)
    .single()

  const role = row?.role as Role | undefined
  if (!role) return null

  const actorName: string =
    (row?.full_name as string | null)?.trim() ||
    (row?.username as string | null) ||
    user.email ||
    'Staff'

  return { userId: user.id, role, actorName }
}

/**
 * Admin portal shell. Admits ADMIN and both lead roles; everyone else leaves
 * the site's admin area entirely.
 */
export async function requirePortalAccess(): Promise<PortalViewer> {
  const viewer = await readViewer()
  if (!viewer || !isPortalRole(viewer.role)) redirect('/')
  return viewer
}

/**
 * Full admin. A lead is redirected to check-in rather than off the site — they
 * are staff who took a wrong turn, not an intruder.
 */
export async function requireFullAdmin(): Promise<PortalViewer> {
  const viewer = await readViewer()
  if (!viewer) redirect('/')
  if (viewer.role === ROLES.ADMIN) return viewer
  redirect(isPortalRole(viewer.role) ? LEAD_HOME : '/')
}

/**
 * The Events pages. Admits ADMIN and STRIDE_LEAD; the page must then narrow a
 * stride lead to stride-lead-created events with canManageEvent /
 * ownerRoleFilter. A CHECKIN_LEAD is sent back to check-in.
 */
export async function requireEventsAccess(): Promise<PortalViewer> {
  const viewer = await readViewer()
  if (!viewer) redirect('/')
  if (isEventRole(viewer.role)) return viewer
  redirect(isPortalRole(viewer.role) ? LEAD_HOME : '/')
}

/**
 * Check-in, the one surface every portal role shares.
 *
 * Returns null instead of redirecting so callers embedded in a page render
 * (the wallet-pass scan handler) can decline the mutation without hijacking
 * the response.
 */
export async function getCheckInActor(): Promise<PortalViewer | null> {
  const viewer = await readViewer()
  if (!viewer || !isPortalRole(viewer.role)) return null
  return viewer
}
