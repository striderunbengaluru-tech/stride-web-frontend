import { NextResponse, after } from 'next/server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { eventRegsTag, getPackageSpotsTaken } from '@/lib/data/events'
import { nanoid } from 'nanoid'
import Razorpay from 'razorpay'
import { createClient } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { registerEventSchema } from '@/lib/validations/events'
import { requiresGuardianConsent } from '@/lib/utils/age'
import { revalidateLeaderboard } from '@/lib/leaderboard'
import { sendConfirmationEmailOnce } from '@/lib/email/send-hooks'
import { CLEARABLE_REGISTRATION_STATUSES } from '@/lib/events/invite-only'
import { findActiveCoupon } from '@/lib/events/coupon-lookup'
import { applyCoupon } from '@/lib/events/coupons'
import { REGISTRATION_BLOCKED_COPY } from '@/lib/events/registration-blocked'
import {
  isChoiceFieldType, sumPackageAmountPaise, selectableTierIds,
  type AdditionalField, type EventPackage, type SelectedPackage,
} from '@/types/event'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // A blacklisted account cannot start a registration or an application. Read
  // fresh on every attempt and before anything is written, so an admin's
  // change applies at once. Fails closed: if the flag can't be read, nobody is
  // waved through. The copy matches the disabled button on the event page.
  const { data: account, error: accountError } = await adminClient
    .from('users')
    .select('is_blacklisted')
    .eq('id', user.id)
    .maybeSingle()

  if (accountError) {
    console.error('[Register] Failed to read account standing', accountError)
    return NextResponse.json({ error: 'Could not start your registration. Please try again.' }, { status: 500 })
  }
  if (account?.is_blacklisted === true) {
    return NextResponse.json({ error: REGISTRATION_BLOCKED_COPY }, { status: 403 })
  }

  const body = await request.json()
  const parsed = registerEventSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Please fill all required fields' }, { status: 400 })
  }

  const { eventId, fullName, dateOfBirth, gender, contactNumber, emergencyContactNumber, acceptedTerms, customResponses, selectedPackageIds, couponCode, marketingOptIn } = parsed.data

  // Persist participant details on the user row — idempotent (re-running with
  // the same values is a no-op). full_name overwrites any previous value so
  // the user can correct typos at any time.
  //
  // The marketing opt-in is written only when ticked. An unticked box leaves an
  // existing opt-in alone: revoking is done from the profile toggle or the
  // unsubscribe link, never as a side effect of signing up for a run.
  const { error: profileError } = await adminClient
    .from('users')
    .update({
      full_name: fullName,
      date_of_birth: dateOfBirth,
      gender,
      contact_number: contactNumber,
      emergency_contact_number: emergencyContactNumber,
      ...(marketingOptIn === true
        ? { marketing_opt_in: true, marketing_opt_in_at: new Date().toISOString() }
        : {}),
    })
    .eq('id', user.id)

  if (profileError) {
    console.error('[Register] Failed to save participant details', profileError)
    return NextResponse.json({ error: 'Could not save your details. Please try again.' }, { status: 500 })
  }

  // Under-18s are kept off the public leaderboard, and this is where a date of
  // birth usually first lands. Purge so a minor never sits on the cached board
  // for a window — rare enough that the purge costs nothing in practice.
  if (requiresGuardianConsent(dateOfBirth)) revalidateLeaderboard()

  const { data: event } = await adminClient
    .from('events')
    .select('id, name, slug, status, price_paise, capacity, additional_fields, event_date, terms_and_conditions, invite_only, registrations_closed, packages, packages_enabled, packages_multi_select, packages_progressive')
    .eq('id', eventId)
    .single()

  if (!event || event.status !== 'PUBLISHED') {
    return NextResponse.json({ error: 'Event not found' }, { status: 404 })
  }

  // Invite-only: this registration is a free application an admin has to
  // approve. Price and packages are ignored for the duration — see the branch
  // below and the matching guard inside register_for_event, which reads the
  // flag under the event-row lock and is the authoritative one.
  const inviteOnly = event.invite_only === true

  // An admin has closed sign-ups. Checked before everything else — a closed
  // event accepts no ticket and no application — and repeated inside
  // register_for_event under the event-row lock, which is the authoritative
  // one. The message is deliberately identical to the capacity path: to a
  // runner a paused run and a sold-out run are the same thing.
  if (event.registrations_closed === true) {
    return NextResponse.json({ error: 'Event is full' }, { status: 409 })
  }

  // If the event has terms, acceptance is mandatory — defense in depth (UI also gates this).
  if (event.terms_and_conditions && event.terms_and_conditions.trim().length > 0 && acceptedTerms !== true) {
    return NextResponse.json({ error: 'You must accept the terms & conditions' }, { status: 400 })
  }

  // Block registration for past events — defense in depth (UI also disables the button).
  if (event.event_date && new Date(event.event_date).getTime() < Date.now()) {
    return NextResponse.json({ error: 'This event has concluded.' }, { status: 409 })
  }

  // Validate dynamic custom fields against the event's schema.
  let eventFields: AdditionalField[] = []
  try { eventFields = JSON.parse(event.additional_fields ?? '[]') as AdditionalField[] }
  catch { eventFields = [] }

  const filteredResponses: Record<string, string | number> = {}
  for (const field of eventFields) {
    const raw = customResponses[field.id]
    const isEmpty = raw === undefined || raw === null || String(raw).trim() === ''

    if (field.required && isEmpty) {
      return NextResponse.json({ error: `"${field.label}" is required`, fieldId: field.id }, { status: 400 })
    }
    if (isEmpty) continue

    if (field.type === 'number') {
      const num = Number(raw)
      if (Number.isNaN(num)) {
        return NextResponse.json({ error: `"${field.label}" must be a number`, fieldId: field.id }, { status: 400 })
      }
      filteredResponses[field.id] = num
      continue
    }
    if (field.type === 'link') {
      const str = String(raw).trim()
      try { new URL(str) }
      catch {
        return NextResponse.json({ error: `"${field.label}" must be a valid URL (start with http:// or https://)`, fieldId: field.id }, { status: 400 })
      }
      filteredResponses[field.id] = str
      continue
    }
    if (isChoiceFieldType(field.type)) {
      // Only the admin's own options may be stored — a hand-rolled request must
      // not be able to write arbitrary text into a choice answer.
      const str = String(raw).trim()
      if (!(field.options ?? []).includes(str)) {
        return NextResponse.json({ error: `"${field.label}" must be one of the listed options`, fieldId: field.id }, { status: 400 })
      }
      filteredResponses[field.id] = str
      continue
    }
    filteredResponses[field.id] = String(raw).trim()
  }
  const customResponsesJson = JSON.stringify(filteredResponses)

  // ── Resolve what this registration costs ───────────────────────────────────
  // The client sends package IDS. Every amount is read back from the event's own
  // package list, so a hand-rolled request cannot name its own price. Same
  // whitelist idiom as the choice fields above.
  // Invite-only applications are free, whatever the event's price says. Any
  // selectedPackageIds that arrive are ignored rather than rejected: a runner
  // whose page was cached from before the toggle flipped should not hit an
  // error. The DB discards them too, so this is belt and braces.
  let chargeTotalPaise = inviteOnly ? 0 : event.price_paise
  let selectedPackagesJson: string | null = null
  // Populated alongside the price resolution so a PACKAGE_FULL outcome can be
  // reported using the name the runner actually saw, not an opaque id.
  let packageNameById = new Map<string, string>()

  if (event.packages_enabled && !inviteOnly) {
    let defined: EventPackage[] = []
    try { defined = JSON.parse(event.packages ?? '[]') as EventPackage[] }
    catch { defined = [] }

    if (defined.length === 0) {
      // packages_enabled with nothing to pick — the admin action prevents this,
      // so a row in this state is corrupt rather than merely misconfigured.
      console.error('[Register] packages_enabled but no valid packages', { eventId })
      return NextResponse.json({ error: 'Registration is unavailable for this event.' }, { status: 409 })
    }

    const ids = [...new Set(selectedPackageIds)]
    if (ids.length === 0) {
      return NextResponse.json({ error: 'Please choose a package' }, { status: 400 })
    }
    if (!event.packages_multi_select && ids.length > 1) {
      return NextResponse.json({ error: 'Only one package can be selected for this event' }, { status: 400 })
    }

    // Which tiers the event is offering at this moment. Under progressive
    // pricing only one is open at a time, and an admin may have pinned others
    // shut — neither of which the client can be trusted to respect. The modal
    // greys the button out; this is the boundary that actually refuses it.
    //
    // Capacity is still settled by register_for_event under its row lock. This
    // check only decides whether the tier was on offer, so a stale count here
    // can at worst let a request through to be refused there as PACKAGE_FULL.
    const spotsTaken = await getPackageSpotsTaken(eventId)
    const openTierIds = selectableTierIds(defined, spotsTaken, event.packages_progressive === true)

    const chosen: SelectedPackage[] = []
    for (const id of ids) {
      const match = defined.find(pkg => pkg.id === id)
      if (!match) {
        return NextResponse.json({ error: 'That package is no longer available' }, { status: 400 })
      }
      if (!openTierIds.has(match.id)) {
        return NextResponse.json(
          { error: `${match.name} isn't open for registration right now.` },
          { status: 409 },
        )
      }
      chosen.push({ id: match.id, name: match.name, amountPaise: match.amountPaise })
    }

    chargeTotalPaise = sumPackageAmountPaise(chosen)
    selectedPackagesJson = JSON.stringify(chosen)
    packageNameById = new Map(defined.map(pkg => [pkg.id, pkg.name]))
  }

  // ── Apply a coupon, if one was redeemed ────────────────────────────────────
  // Deliberately here: everything downstream reads `chargeTotalPaise`, so this
  // is the last point at which the amount can change and the only place it has
  // to. The free-vs-paid branch below, `p_amount_due_paise` on the insert and
  // `orders.create({ amount })` all take their value from it, which is why
  // verify-payment and the webhook need no knowledge of coupons at all — they
  // keep comparing the captured amount against amount_due_paise.
  //
  // A 100% coupon needs no special case: it drives the total to 0 and the
  // existing free branch confirms immediately without touching Razorpay.
  let appliedCouponCode: string | null = null
  let appliedCouponPercent: number | null = null
  let appliedDiscountPaise: number | null = null

  // Skipped for invite-only (an application is free, so there is no total) and
  // for an already-free total (a percentage of nothing is nothing). A code sent
  // in either case is ignored rather than rejected: someone whose page was
  // cached from before the event changed should not hit an error.
  if (couponCode && !inviteOnly && chargeTotalPaise > 0) {
    // Resolved from the database a SECOND time, on purpose. The member's
    // successful preview a moment ago is not evidence the coupon is still live —
    // an admin can revoke between the preview and this submit, and revocation is
    // meant to bite immediately.
    const coupon = await findActiveCoupon(eventId, couponCode)

    if (!coupon) {
      // Refused rather than silently charged full price. Someone who applied a
      // 50% coupon consented to the discounted amount, not to the original.
      return NextResponse.json(
        { error: 'This coupon is not valid.', field: 'couponCode' },
        { status: 409 },
      )
    }

    const math = applyCoupon(chargeTotalPaise, coupon.percent)
    chargeTotalPaise = math.payablePaise
    appliedCouponCode = coupon.code
    appliedCouponPercent = coupon.percent
    appliedDiscountPaise = math.discountPaise
  }

  const { data: existing } = await adminClient
    .from('event_registrations')
    // razorpay_order_id + amount_due_paise ride along for the resume path
    // below, which reuses an in-flight order rather than minting a second one.
    .select('id, status, razorpay_order_id, amount_due_paise')
    .eq('event_id', eventId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (existing?.status === 'CONFIRMED') {
    return NextResponse.json({ error: 'Already registered' }, { status: 409 })
  }

  // One application per invite-only window. An applicant awaiting a decision
  // must not be able to re-submit, and a runner who wasn't selected must not be
  // able to re-apply — but once the mode is switched off they CAN buy a ticket
  // like anyone else, which is why REJECTED is only blocking while it's on.
  if (existing?.status === 'APPLIED') {
    return NextResponse.json({ error: 'We are already reviewing your application. Stay tuned.' }, { status: 409 })
  }
  if (existing?.status === 'REJECTED' && inviteOnly) {
    return NextResponse.json({ error: 'Applications for this event are closed for your account.' }, { status: 409 })
  }

  // ── Resume an in-flight checkout instead of minting a second order ────────
  // A runner whose first payment attempt failed comes back through this route.
  // Clearing their row and creating a FRESH Razorpay order (the block below)
  // left the PREVIOUS order live and payable in whatever tab it was opened in,
  // and once the row that named it was gone a payment against it matched
  // nothing — the runner stayed unconfirmed while their money sat in Razorpay.
  // So when nothing about the charge has changed, hand back the SAME order and
  // let them retry against it: one order per attempt-series, and it is the
  // order both confirm paths are actually watching.
  //
  // Gated on an identical amount because a Razorpay order's amount is
  // immutable — a different package, or a coupon applied on the second pass,
  // genuinely does need a new order and falls through below.
  const reusableOrderId =
    existing?.status === 'PENDING' &&
    !inviteOnly &&
    chargeTotalPaise > 0 &&
    existing.amount_due_paise === chargeTotalPaise
      ? existing.razorpay_order_id
      : null

  if (existing && reusableOrderId) {
    const razorpay = new Razorpay({
      key_id: process.env.STRIDE_RAZORPAY_KEY_ID ?? '',
      key_secret: process.env.STRIDE_RAZORPAY_KEY_SECRET ?? '',
    })

    // Left null when Razorpay cannot be reached, which drops through to the
    // clear-and-recreate path — the behaviour this branch replaced. A runner
    // must never be blocked from registering by our inability to read an old
    // order.
    let order: { status?: string } | null = null
    try {
      order = await razorpay.orders.fetch(reusableOrderId)
    } catch (err) {
      console.error('[Register] Could not read the in-flight order; starting a new one', {
        registrationId: existing.id,
        orderId: reusableOrderId,
        err,
      })
    }

    if (order?.status === 'paid') {
      // They have ALREADY paid and the confirmation never landed — precisely the
      // failure this route is being changed to stop. Never hand a paid order
      // back to Checkout (it refuses one) and never charge a second time:
      // settle the registration from the captured payment and send them to
      // their ticket.
      let capturedId: string | null = null
      try {
        const { items } = await razorpay.orders.fetchPayments(reusableOrderId)
        const captured = items.find(
          payment => payment.status === 'captured' && Number(payment.amount) === chargeTotalPaise,
        )
        capturedId = captured ? String(captured.id) : null
      } catch (err) {
        console.error('[Register] Could not read payments on a paid order', {
          registrationId: existing.id,
          orderId: reusableOrderId,
          err,
        })
      }

      if (capturedId) {
        const { data: outcome } = await adminClient.rpc('confirm_registration', {
          p_registration_id: existing.id,
          p_razorpay_payment_id: capturedId,
          p_amount_paid_paise: chargeTotalPaise,
        })

        if (outcome === 'CONFIRMED' || outcome === 'ALREADY_CONFIRMED') {
          console.warn('[Register] Settled an already-paid order on re-registration', {
            registrationId: existing.id,
            orderId: reusableOrderId,
            outcome,
          })
          revalidateTag(eventRegsTag(eventId), { expire: 0 })
          revalidatePath(`/events/${event.slug}`)
          if (outcome === 'CONFIRMED') after(() => sendConfirmationEmailOnce(existing.id))
          // No razorpayOrderId in the payload, so the modal routes straight to
          // the confirmation page instead of opening Checkout.
          return NextResponse.json({ registrationId: existing.id, slug: event.slug })
        }

        console.error('[Register] Paid order did not confirm', {
          registrationId: existing.id,
          orderId: reusableOrderId,
          outcome,
        })
      }

      // Paid, but we could not settle it here. Refuse rather than charge again;
      // the webhook and a human both still have a path to fix it.
      return NextResponse.json(
        { error: "You've already paid for this event — we're finalising it. Please contact support if your ticket doesn't appear shortly." },
        { status: 409 },
      )
    }

    if (order) {
      // 'created' or 'attempted' — still payable. Save any edited answers on the
      // row we are keeping, then hand the same order straight back.
      const { error: reuseError } = await adminClient
        .from('event_registrations')
        .update({ custom_responses: customResponsesJson, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .eq('status', 'PENDING')

      if (reuseError) {
        console.error('[Register] Could not update the resumed registration', reuseError)
        return NextResponse.json({ error: 'Could not complete your registration. Please try again.' }, { status: 500 })
      }

      return NextResponse.json({
        registrationId: existing.id,
        slug: event.slug,
        razorpayOrderId: reusableOrderId,
        amount: chargeTotalPaise,
        currency: 'INR',
        eventName: event.name,
        userName: fullName,
        userEmail: user.email,
      })
    }
  }

  // A leftover PENDING (abandoned Razorpay checkout), CANCELLED (failed
  // payment) or REJECTED (not selected, event now open to all) row would trip
  // the unique(event_id, user_id) constraint. Clear it so the runner can start
  // again. A positive allowlist rather than `.neq('CONFIRMED')`: when a sixth
  // status appears later, this no-ops instead of destroying the row.
  if (existing) {
    const { data: cleared, error: delError } = await adminClient
      .from('event_registrations')
      .delete()
      .eq('id', existing.id)
      .in('status', CLEARABLE_REGISTRATION_STATUSES)
      .select('id')
    if (delError) {
      console.error('[Register] Failed to clear prior registration', delError)
      return NextResponse.json({ error: 'Could not complete your registration. Please try again.' }, { status: 500 })
    }
    // Matched nothing: a concurrent request re-inserted, or the row moved to a
    // status we must not clear. Previously the insert below then violated the
    // unique constraint and surfaced as a 500.
    if (!cleared?.length) {
      return NextResponse.json({ error: 'You already have a registration for this event.' }, { status: 409 })
    }
  }

  // Applications are unlimited — capacity gates approvals, not applying.
  if (event.capacity && !inviteOnly) {
    const { count: confirmedCount } = await adminClient
      .from('event_registrations')
      .select('*', { count: 'exact', head: true })
      .eq('event_id', eventId)
      .eq('status', 'CONFIRMED')

    if ((confirmedCount ?? 0) >= event.capacity) {
      return NextResponse.json({ error: 'Event is full' }, { status: 409 })
    }
  }

  const registrationId = nanoid()

  // register_for_event returns 'PACKAGE_FULL:<id>' when that package's own spot
  // budget is exhausted, checked under the same event-row lock as total
  // capacity. Nothing was inserted, so there is no hold to release. `field` lets
  // the modal scroll the package list back into view.
  const PACKAGE_FULL_PREFIX = 'PACKAGE_FULL:'
  function packageFullResponse(outcome: string) {
    const name = packageNameById.get(outcome.slice(PACKAGE_FULL_PREFIX.length))
    return NextResponse.json({
      error: name
        ? `"${name}" is sold out — please pick another package.`
        : 'That package is sold out — please pick another.',
      field: 'packages',
    }, { status: 409 })
  }

  // The toggle can flip between the cached event read above and the RPC's
  // locked read, so BOTH branches below have to tolerate an 'APPLIED' outcome.
  // { expire: 0 }, not the 'max' profile this used to pass. 'max' is
  // stale-while-revalidate: the tagged count keeps serving its old value and
  // refreshes behind the request, so the revalidatePath below re-rendered the
  // page against a spots-left figure from before this registration and cached
  // that. updateTag() would be the direct equivalent but is Server-Action-only,
  // and this is a route handler, so the profile carries the same intent.
  const appliedResponse = () => {
    revalidateTag(eventRegsTag(eventId), { expire: 0 })
    revalidatePath(`/events/${event.slug}`)
    return NextResponse.json({ registrationId, slug: event.slug, applied: true })
  }
  const alreadyRegisteredResponse = () =>
    NextResponse.json({ error: 'You already have a registration for this event.' }, { status: 409 })
  // The admin closed the event between our read above and the RPC's locked
  // read. Nothing was inserted, so there is no hold to release.
  const registrationsClosedResponse = () =>
    NextResponse.json({ error: 'Event is full' }, { status: 409 })

  // ── Invite-only: record a free application and stop ────────────────────────
  // No Razorpay, no confirmation email. The runner hears nothing until an admin
  // approves them, which is what sends the "You're selected" mail.
  if (inviteOnly) {
    const { data: outcome, error: rpcError } = await adminClient.rpc('register_for_event', {
      p_registration_id: registrationId,
      p_event_id: eventId,
      p_user_id: user.id,
      p_status: 'APPLIED',
      p_custom_responses: customResponsesJson,
      p_selected_packages: null,
      p_amount_due_paise: 0,
    })
    if (rpcError) {
      console.error('[Register] Application failed', rpcError)
      return NextResponse.json({ error: 'Could not submit your application. Please try again.' }, { status: 500 })
    }
    if (outcome === 'REGISTRATIONS_CLOSED') return registrationsClosedResponse()
    if (outcome === 'ALREADY_REGISTERED') return alreadyRegisteredResponse()
    if (outcome !== 'APPLIED') {
      console.error('[Register] Unexpected application outcome', outcome)
      return NextResponse.json({ error: 'Could not submit your application. Please try again.' }, { status: 500 })
    }
    return appliedResponse()
  }

  // Nothing to charge — confirm immediately. Keyed off the resolved total, not
  // event.price_paise, so a ₹0 package (or an all-free selection) skips Razorpay
  // exactly like a free event does. The seat cap is enforced atomically inside
  // register_for_event (SELECT ... FOR UPDATE on the event row) so two
  // concurrent last-seat registrations cannot both insert a CONFIRMED row.
  if (chargeTotalPaise === 0) {
    const { data: outcome, error: rpcError } = await adminClient.rpc('register_for_event', {
      p_registration_id: registrationId,
      p_event_id: eventId,
      p_user_id: user.id,
      p_status: 'CONFIRMED',
      p_custom_responses: customResponsesJson,
      p_selected_packages: selectedPackagesJson,
      p_amount_due_paise: chargeTotalPaise,
      p_coupon_code: appliedCouponCode,
      p_coupon_percent: appliedCouponPercent,
      p_discount_paise: appliedDiscountPaise,
    })
    if (rpcError) {
      console.error('[Register] Registration failed', rpcError)
      return NextResponse.json({ error: 'Could not complete your registration. Please try again.' }, { status: 500 })
    }
    if (outcome === 'CAPACITY_FULL') {
      return NextResponse.json({ error: 'Event is full' }, { status: 409 })
    }
    if (outcome === 'REGISTRATIONS_CLOSED') return registrationsClosedResponse()
    if (typeof outcome === 'string' && outcome.startsWith(PACKAGE_FULL_PREFIX)) {
      return packageFullResponse(outcome)
    }
    // The event became invite-only between our read and the RPC's lock.
    if (outcome === 'APPLIED') return appliedResponse()
    if (outcome === 'ALREADY_REGISTERED') return alreadyRegisteredResponse()
    if (outcome !== 'INSERTED') {
      console.error('[Register] Unexpected registration outcome', outcome)
      return NextResponse.json({ error: 'Could not complete your registration. Please try again.' }, { status: 500 })
    }
    // Bust the event page's server cache so back-navigation shows
    // "You're registered ✓" instead of a stale Register CTA, and purge the
    // cached confirmed-count so spots-left is exact after every registration.
    revalidateTag(eventRegsTag(eventId), { expire: 0 })
    revalidatePath(`/events/${event.slug}`)
    after(() => sendConfirmationEmailOnce(registrationId))
    return NextResponse.json({ registrationId, slug: event.slug })
  }

  // Paid event — reserve the seat as PENDING FIRST through the atomic capacity
  // guard (an in-checkout PENDING hold reserves a seat for 15 min), THEN create
  // the Razorpay order and attach it. Reserving before charging means we never
  // create an order for a seat that's already gone.
  const { data: outcome, error: rpcError } = await adminClient.rpc('register_for_event', {
    p_registration_id: registrationId,
    p_event_id: eventId,
    p_user_id: user.id,
    p_status: 'PENDING',
    p_custom_responses: customResponsesJson,
    p_selected_packages: selectedPackagesJson,
    // Persisted so verify-payment and the webhook can compare the captured
    // amount against this registration's own total. It can't be re-derived from
    // events.price_paise once packages — or a coupon — are in play, which is
    // exactly why those two callers keep working unchanged.
    p_amount_due_paise: chargeTotalPaise,
    // Snapshot of what was redeemed, written in the same insert so a
    // registration can never exist with a discounted amount and no record of
    // why.
    p_coupon_code: appliedCouponCode,
    p_coupon_percent: appliedCouponPercent,
    p_discount_paise: appliedDiscountPaise,
  })
  if (rpcError) {
    console.error('[Register] Registration failed', rpcError)
    return NextResponse.json({ error: 'Could not complete your registration. Please try again.' }, { status: 500 })
  }
  if (outcome === 'CAPACITY_FULL') {
    return NextResponse.json({ error: 'Event is full' }, { status: 409 })
  }
  if (outcome === 'REGISTRATIONS_CLOSED') return registrationsClosedResponse()
  if (typeof outcome === 'string' && outcome.startsWith(PACKAGE_FULL_PREFIX)) {
    return packageFullResponse(outcome)
  }
  // The event became invite-only between our read and the RPC's lock: the row
  // was recorded as a free application, so there is nothing to charge.
  if (outcome === 'APPLIED') return appliedResponse()
  if (outcome === 'ALREADY_REGISTERED') return alreadyRegisteredResponse()
  if (outcome !== 'INSERTED') {
    console.error('[Register] Unexpected registration outcome', outcome)
    return NextResponse.json({ error: 'Could not complete your registration. Please try again.' }, { status: 500 })
  }

  const razorpay = new Razorpay({
    key_id: process.env.STRIDE_RAZORPAY_KEY_ID ?? '',
    key_secret: process.env.STRIDE_RAZORPAY_KEY_SECRET ?? '',
  })

  let order
  try {
    order = await razorpay.orders.create({
      amount: chargeTotalPaise,
      currency: 'INR',
      receipt: registrationId,
    })
  } catch (err) {
    console.error('[Register] Razorpay order creation failed', err)
    // Release the seat we just reserved so the abandoned hold doesn't linger.
    await adminClient.from('event_registrations').delete().eq('id', registrationId)
    return NextResponse.json({ error: 'Payment initialisation failed' }, { status: 500 })
  }

  const { error: orderLinkError } = await adminClient
    .from('event_registrations')
    .update({ razorpay_order_id: order.id })
    .eq('id', registrationId)
  if (orderLinkError) {
    console.error('[Register] Failed to attach Razorpay order id', orderLinkError)
    await adminClient.from('event_registrations').delete().eq('id', registrationId)
    return NextResponse.json({ error: 'Payment initialisation failed' }, { status: 500 })
  }

  return NextResponse.json({
    registrationId,
    slug: event.slug,
    razorpayOrderId: order.id,
    amount: chargeTotalPaise,
    currency: 'INR',
    eventName: event.name,
    userName: fullName,
    userEmail: user.email,
  })
}
