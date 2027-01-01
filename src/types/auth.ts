export const ROLES = {
  GUEST: 'GUEST',
  MEMBER: 'MEMBER',
  /**
   * Check-in staff. Opens the admin portal and reaches the check-in screen,
   * and nothing else: no events, no registrations, no users. Granted and
   * revoked by an ADMIN only.
   */
  CHECKIN_LEAD: 'CHECKIN_LEAD',
  /**
   * Run staff. Opens the admin portal, but only reaches check-in and the
   * Events tab — and on Events only stride-lead-created events
   * (events.owner_role = 'STRIDE_LEAD'); admin-created events are invisible to
   * them. Every other admin surface treats a STRIDE_LEAD as an outsider.
   * Granted and revoked by an ADMIN only.
   *
   * Deliberately NOT a lesser admin: nothing that keys off ADMIN (products,
   * users, races, the RLS policies on the admin tables, the last-admin
   * protection) should ever match a lead. See lib/auth/admin-access.ts for the
   * guards and lib/auth/event-access.ts for the event ownership rule.
   */
  STRIDE_LEAD: 'STRIDE_LEAD',
  ADMIN: 'ADMIN',
} as const

export type Role = (typeof ROLES)[keyof typeof ROLES]

/** The name each role goes by on screen. Stored values never reach the UI raw. */
export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Admin',
  STRIDE_LEAD: 'Stride Lead',
  CHECKIN_LEAD: 'Check-in Lead',
  MEMBER: 'Member',
  GUEST: 'Guest',
}

export function roleLabel(role: string | null | undefined): string {
  return ROLE_LABELS[role as Role] ?? ROLE_LABELS.GUEST
}

/**
 * Roles allowed to load the admin portal shell at all.
 *
 * Being in this list buys you the layout and check-in, and nothing else — each
 * page still declares the access it needs.
 */
export const PORTAL_ROLES: readonly Role[] = [ROLES.ADMIN, ROLES.STRIDE_LEAD, ROLES.CHECKIN_LEAD]

export function isPortalRole(role: string | null | undefined): role is Role {
  return PORTAL_ROLES.includes(role as Role)
}

/**
 * Roles allowed on the Events pages and event writes. A CHECKIN_LEAD is
 * deliberately absent. A STRIDE_LEAD is then narrowed to stride-lead-created
 * events by lib/auth/event-access.ts.
 */
export const EVENT_ROLES: readonly Role[] = [ROLES.ADMIN, ROLES.STRIDE_LEAD]

export function isEventRole(role: string | null | undefined): role is Role {
  return EVENT_ROLES.includes(role as Role)
}

/**
 * Where a lead's portal begins — and, for a CHECKIN_LEAD, ends.
 *
 * Lives here rather than beside the guards in lib/auth/admin-access.ts because
 * client components need it too (the profile role badge links to it), and that
 * module reaches for next/headers via the Supabase server client — importing it
 * from the client would break the build.
 */
export const LEAD_HOME = '/admin/check-in'
