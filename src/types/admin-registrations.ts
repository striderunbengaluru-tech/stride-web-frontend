import type { SelectedPackage, AdditionalField, CustomResponses } from '@/types/event'

// Shapes for the admin Events tab's per-event registrations panel. Built
// server-side by loadEventRegistrations() and rendered by EventRegistrationsPanel.

export type EventSummary = {
  id: string
  name: string
  slug: string
  event_date: string | null
  price_paise: number
  /** Resolved server-side so a package event reads "From ₹X", not "Free". */
  price_label: string
  is_free: boolean
  capacity: number | null
  status: string
  total_registrations: number
  confirmed_count: number
  checked_in_count: number
  cancelled_count: number
  /** Invite-only applications awaiting a decision. Computed in JS — see below. */
  applied_count: number
  /** Applications turned down. */
  rejected_count: number
  /** Approved on a paid event, not yet paid. Holds a seat. */
  awaiting_payment_count: number
  /** Registering on this event is a free application an admin approves. */
  invite_only: boolean
  /** First banner image, falling back to cover_url. Null when neither is set. */
  banner_url: string | null
}

export type Attendee = {
  registration_id: string
  user_id: string
  full_name: string | null
  username: string | null
  runner_tag: string | null
  email: string | null
  status: string
  registered_at: string
  checked_in_at: string | null
  /** Packages bought, snapshotted at registration. Empty for non-package events. */
  packages: SelectedPackage[]
  amount_due_paise: number | null
  /**
   * The coupon this registration redeemed, snapshotted at the time. Null for the
   * overwhelming majority. `amount_due_paise` above is already the DISCOUNTED
   * figure, so the original total is amount_due_paise + discount_paise.
   */
  coupon_code: string | null
  coupon_percent: number | null
  discount_paise: number | null
  /** Answers to the event's custom questions, keyed by AdditionalField id. */
  custom_responses: CustomResponses
  // ── Profile columns, joined from `users` ──
  // Drives the tier badge, the contact line and the CSV export.
  avatar_url: string | null
  contact_number: string | null
  emergency_contact_number: string | null
  gender: string | null
  /**
   * Resolved server-side. Only the age reaches the browser — a date of birth is
   * a far stronger identifier than a year count, and nothing on this screen or
   * in the CSV needs it.
   */
  age: number | null
  location: string | null
  /** Barred from new sign-ups. This registration itself is unaffected. */
  is_blacklisted: boolean
  runs_completed: number
  role: string
  // ── Signals across ALL of this runner's registrations (lib/admin/user-stats) ──
  // Aggregates only: a lead sees these numbers without learning which events
  // they came from.
  /** Finished confirmed sign-ups — the show-up rate's denominator. */
  signups: number
  /** How many of those the runner checked in to. */
  check_ins: number
  /** Has paid for at least one event. */
  paid_user: boolean
  /** How many events they have paid for. */
  paid_events: number
  /** Every confirmed registration, paid or free. */
  confirmed_events: number
  /** Most recent check-in at any non-test event (ISO), or null if they have never run. */
  last_run_at: string | null
  /** Whole IST days since that check-in, worked out on the server. Null = never ran. */
  days_since_run: number | null
}

export type EventWithAttendees = EventSummary & {
  attendees: Attendee[]
  /** Distinct package names across this event's attendees — drives the filter. */
  package_names: string[]
  /**
   * The event's custom questions, in the admin's authored order. Answers live
   * per attendee; the questions live here so a runner who skipped an optional
   * one still shows the question with a blank, and so the order is stable
   * across attendees rather than following JSON key order.
   */
  custom_fields: AdditionalField[]
}
