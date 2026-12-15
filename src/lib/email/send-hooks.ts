import { adminClient } from '@/lib/supabase/admin'
import { sendEmail } from './brevo'
import { applicationNotSelectedEmail, registrationConfirmedEmail, selectedForEventEmail, selectedPaymentDueEmail, welcomeEmail } from './templates'
import { buildGoogleCalendarUrl, calendarDescription } from '@/lib/google-calendar'
import { PRODUCTION_SITE_URL } from '@/lib/site-url'
import type { SelectedPackage } from '@/types/event'

// Emails are read long after the deployment that sent them, and go to real
// inboxes — so every link uses the canonical origin rather than whichever
// environment happened to trigger the send.
const SITE_URL = PRODUCTION_SITE_URL

const WHATSAPP_INVITE_PREFIX = 'https://chat.whatsapp.com/'

/** The community invite link, or null when it is unset or not a WhatsApp invite. */
function communityWhatsappUrl(): string | null {
  const url = process.env.STRIDE_COMMUNITY_WHATSAPP_URL?.trim()
  return url?.startsWith(WHATSAPP_INVITE_PREFIX) ? url : null
}

/**
 * Kill switch for the welcome mail, e.g. to save Brevo quota for a big batch of
 * event mails. The check runs before the claim, so nobody is stamped while it
 * is off: a user who signs up meanwhile gets their welcome mail on their next
 * sign-in after it is switched back on.
 */
const WELCOME_EMAIL_ENABLED = false

/**
 * Send the welcome email exactly once per user. The conditional UPDATE is an
 * atomic claim on `welcome_email_sent_at` — safe to call on every sign-in;
 * existing users are backfilled with a timestamp so only new users match.
 * Never throws.
 */
export async function sendWelcomeEmailOnce(userId: string): Promise<void> {
  if (!WELCOME_EMAIL_ENABLED) return
  try {
    const { data: claimed, error } = await adminClient
      .from('users')
      .update({ welcome_email_sent_at: new Date().toISOString() })
      .eq('id', userId)
      .is('welcome_email_sent_at', null)
      .select('email, full_name, username')

    if (error) {
      console.error('[Email] Welcome claim failed', error)
      return
    }

    const user = claimed?.[0] as { email: string | null; full_name: string | null; username: string } | undefined
    if (!user?.email) return

    const { subject, htmlContent } = welcomeEmail({
      fullName: user.full_name,
      username: user.username,
      siteUrl: SITE_URL,
    })
    await sendEmail({ to: user.email, toName: user.full_name, subject, htmlContent })
  } catch (err) {
    console.error('[Email] Welcome email failed', err)
  }
}

/**
 * Send the booking-confirmation email exactly once per registration. A paid
 * registration can be confirmed by both the verify-payment route and the
 * Razorpay webhook — the atomic claim on `confirmation_email_sent_at`
 * guarantees whichever runs second claims zero rows and no-ops.
 *
 * `variant: 'selected'` swaps in the invite-only wording ("You're selected
 * for X") for an application an admin just approved. It shares the same claim
 * column on purpose: a registration gets exactly one ticket email, whichever
 * path confirmed it.
 *
 * No-ops unless the event has `confirmation_email_enabled` — the per-event
 * opt-in that keeps a big open run from spending Brevo's 300-a-day allowance.
 * The check runs BEFORE the claim, so nothing is stamped while the switch is
 * off and turning it on later leaves the registration still sendable.
 *
 * Never throws.
 */
export async function sendConfirmationEmailOnce(
  registrationId: string,
  variant: 'confirmed' | 'selected' = 'confirmed',
): Promise<void> {
  // Set once the claim succeeds, so the catch below knows whether it owns the
  // stamp and may release it. Without this a Brevo outage would leave the row
  // confirmed, stamped and silent — permanently unrecoverable.
  let claimedStamp = false

  try {
    // Read before claiming: the opt-in switch must be able to short-circuit
    // without leaving a stamp behind, or an event switched on after its first
    // registrations would never be able to email them.
    const { data: reg } = await adminClient
      .from('event_registrations')
      .select('id, amount_paid_paise, razorpay_payment_id, selected_packages, users(email, full_name, runner_tag), events(name, slug, event_date, end_date, location, location_url, strava_route_url, banner_images, confirmation_email_enabled)')
      .eq('id', registrationId)
      .single()

    const user = reg?.users as unknown as { email: string | null; full_name: string | null; runner_tag: string | null } | null
    const event = reg?.events as unknown as {
      name: string
      slug: string
      event_date: string | null
      end_date: string | null
      location: string | null
      location_url: string | null
      /** Run route — Strava, Komoot or any other link the admin pasted. */
      strava_route_url: string | null
      banner_images: string | null
      /** Per-event opt-in. Null on a row created before the column existed. */
      confirmation_email_enabled: boolean | null
    } | null
    if (!user?.email || !event) return
    if (event.confirmation_email_enabled !== true) return

    const { data: claimed, error } = await adminClient
      .from('event_registrations')
      .update({ confirmation_email_sent_at: new Date().toISOString() })
      .eq('id', registrationId)
      .eq('status', 'CONFIRMED')
      .is('confirmation_email_sent_at', null)
      .select('id')

    if (error) {
      console.error('[Email] Confirmation claim failed', error)
      return
    }
    if (!claimed?.length) return
    claimedStamp = true

    let bannerUrl: string | null = null
    try { bannerUrl = (JSON.parse(event.banner_images ?? '[]') as string[])[0] ?? null } catch { /* keep null */ }

    // The package snapshot taken at registration, so the ticket email shows what
    // they actually bought even if an admin edits the event's packages later.
    let selectedPackages: SelectedPackage[] = []
    try { selectedPackages = JSON.parse(reg?.selected_packages ?? '[]') as SelectedPackage[] }
    catch { selectedPackages = [] }

    const calendarUrl = event.event_date
      ? buildGoogleCalendarUrl({
          eventName: event.name,
          startIso: event.event_date,
          endIso: event.end_date,
          location: event.location,
          description: calendarDescription({
            siteUrl: SITE_URL,
            eventSlug: event.slug,
            registrationId,
            runnerTag: user.runner_tag,
            location: event.location,
          }),
        })
      : null

    const buildEmail = variant === 'selected' ? selectedForEventEmail : registrationConfirmedEmail
    const { subject, htmlContent } = buildEmail({
      fullName: user.full_name,
      eventName: event.name,
      eventSlug: event.slug,
      eventDate: event.event_date,
      location: event.location,
      locationUrl: event.location_url,
      routeUrl: event.strava_route_url,
      bannerUrl,
      runnerTag: user.runner_tag,
      calendarUrl,
      confirmationUrl: `${SITE_URL}/events/${event.slug}/confirmation/${registrationId}`,
      amountPaidPaise: reg?.amount_paid_paise ?? null,
      paymentId: reg?.razorpay_payment_id ?? null,
      selectedPackages,
      // Missing link drops that one line; it never holds up a ticket mail.
      whatsappUrl: communityWhatsappUrl(),
    })
    // sendEmail reports a Brevo rejection (e.g. the daily quota is spent) as
    // false rather than throwing. Throw here so the catch releases the claim
    // and the registration stays sendable.
    const sent = await sendEmail({ to: user.email, toName: user.full_name, subject, htmlContent })
    if (!sent) throw new Error('Brevo did not accept the confirmation email')
  } catch (err) {
    console.error('[Email] Confirmation email failed', err)

    // Release the claim so a later attempt can re-take it. Only safe when this
    // call is the one that took it, and only for a row still holding OUR stamp
    // — the `is not null` guard keeps a concurrent successful send's stamp.
    if (claimedStamp) {
      await adminClient
        .from('event_registrations')
        .update({ confirmation_email_sent_at: null })
        .eq('id', registrationId)
        .not('confirmation_email_sent_at', 'is', null)
    }
  }
}

/** GA4 campaign tags on the pay link. Matches the scripts/ campaign mails. */
const PAYMENT_DUE_UTM = 'utm_source=brevo&utm_medium=email&utm_campaign=invite_payment_due'

/**
 * Send the "you're selected, pay to confirm" mail exactly once per approval.
 * The atomic claim on `payment_due_email_sent_at` makes a double-click on
 * Approve harmless.
 *
 * Deliberately NOT gated on `confirmation_email_enabled`. That switch exists to
 * save Brevo quota on big open runs; this mail is the only way an approved
 * runner learns they must act, so skipping it would strand their seat.
 *
 * Never throws.
 */
export async function sendPaymentDueEmailOnce(registrationId: string): Promise<void> {
  let claimedStamp = false

  try {
    const { data: claimed, error } = await adminClient
      .from('event_registrations')
      .update({ payment_due_email_sent_at: new Date().toISOString() })
      .eq('id', registrationId)
      .eq('status', 'AWAITING_PAYMENT')
      .is('payment_due_email_sent_at', null)
      .select('amount_due_paise, users(email, full_name), events(name, slug, event_date, end_date, location, location_url, strava_route_url, banner_images)')

    if (error) {
      console.error('[Email] Payment-due claim failed', error)
      return
    }
    const row = claimed?.[0]
    if (!row) return
    claimedStamp = true

    const user = row.users as unknown as { email: string | null; full_name: string | null } | null
    const event = row.events as unknown as {
      name: string
      slug: string
      event_date: string | null
      end_date: string | null
      location: string | null
      location_url: string | null
      strava_route_url: string | null
      banner_images: string | null
    } | null
    if (!user?.email || !event || !row.amount_due_paise) return

    let bannerUrl: string | null = null
    try { bannerUrl = (JSON.parse(event.banner_images ?? '[]') as string[])[0] ?? null } catch { /* keep null */ }

    const { subject, htmlContent } = selectedPaymentDueEmail({
      fullName: user.full_name,
      eventName: event.name,
      eventSlug: event.slug,
      eventDate: event.event_date,
      eventEndDate: event.end_date,
      location: event.location,
      locationUrl: event.location_url,
      routeUrl: event.strava_route_url,
      bannerUrl,
      amountDuePaise: row.amount_due_paise,
      // pay=1 opens the payment popup on arrival (register-button.tsx).
      payUrl: `${SITE_URL}/events/${event.slug}?pay=1&${PAYMENT_DUE_UTM}&utm_content=${encodeURIComponent(event.slug)}`,
    })
    const sent = await sendEmail({ to: user.email, toName: user.full_name, subject, htmlContent })
    if (!sent) throw new Error('Brevo did not accept the payment-due email')
  } catch (err) {
    console.error('[Email] Payment-due email failed', err)
    if (claimedStamp) {
      await adminClient
        .from('event_registrations')
        .update({ payment_due_email_sent_at: null })
        .eq('id', registrationId)
        .not('payment_due_email_sent_at', 'is', null)
    }
  }
}

/**
 * Send the "not selected" mail exactly once per rejected application. The
 * atomic claim on `rejection_email_sent_at` makes a repeat call harmless, and
 * a send Brevo refuses (the daily quota, an outage) releases the claim, so the
 * row stays sendable and the next sweep picks it up again.
 *
 * Deliberately NOT gated on `confirmation_email_enabled`: that switch saves
 * Brevo quota on big open runs, and a rejection only exists on an invite-only
 * event, where this mail is how the applicant learns the outcome.
 *
 * Never throws.
 */
export async function sendRejectionEmailOnce(registrationId: string, whatsappUrl: string): Promise<void> {
  let claimedStamp = false

  try {
    const { data: claimed, error } = await adminClient
      .from('event_registrations')
      .update({ rejection_email_sent_at: new Date().toISOString() })
      .eq('id', registrationId)
      .eq('status', 'REJECTED')
      .is('rejection_email_sent_at', null)
      .select('users(email, full_name), events(name)')

    if (error) {
      console.error('[Email] Rejection claim failed', error)
      return
    }
    const row = claimed?.[0]
    if (!row) return
    claimedStamp = true

    const user = row.users as unknown as { email: string | null; full_name: string | null } | null
    const event = row.events as unknown as { name: string } | null
    // Nobody to write to. The stamp stays, so the sweep does not retry it forever.
    if (!user?.email || !event) return

    const { subject, htmlContent } = applicationNotSelectedEmail({
      fullName: user.full_name,
      eventName: event.name,
      whatsappUrl,
    })
    const sent = await sendEmail({ to: user.email, toName: user.full_name, subject, htmlContent })
    if (!sent) throw new Error('Brevo did not accept the rejection email')
  } catch (err) {
    console.error('[Email] Rejection email failed', err)
    if (claimedStamp) {
      await adminClient
        .from('event_registrations')
        .update({ rejection_email_sent_at: null })
        .eq('id', registrationId)
        .not('rejection_email_sent_at', 'is', null)
    }
  }
}

/** Upper bound on one sweep, so a single admin click cannot run for minutes. */
const REJECTION_SWEEP_LIMIT = 100
const REJECTION_SEND_CHUNK = 5

/**
 * Email every rejected applicant of an event who has not had the mail yet:
 * the ones just rejected, plus any whose earlier send failed. Running it on
 * every Reject is what makes a failed send self-healing rather than lost.
 *
 * Never throws.
 */
export async function sendPendingRejectionEmails(eventId: string, whatsappUrl: string): Promise<void> {
  try {
    const { data, error } = await adminClient
      .from('event_registrations')
      .select('id')
      .eq('event_id', eventId)
      .eq('status', 'REJECTED')
      .is('rejection_email_sent_at', null)
      .order('decided_at', { ascending: true })
      .limit(REJECTION_SWEEP_LIMIT)

    if (error) {
      console.error('[Email] Rejection sweep failed', error)
      return
    }

    const ids = (data ?? []).map(row => row.id as string)
    for (let i = 0; i < ids.length; i += REJECTION_SEND_CHUNK) {
      await Promise.allSettled(
        ids.slice(i, i + REJECTION_SEND_CHUNK).map(id => sendRejectionEmailOnce(id, whatsappUrl)),
      )
    }
  } catch (err) {
    console.error('[Email] Rejection sweep failed', err)
  }
}
