'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Script from 'next/script'
import dynamic from 'next/dynamic'
import type { Components } from 'react-markdown'

// Lazy: react-markdown only loads when a modal with event T&C actually opens,
// keeping it out of the event page's initial JS.
const ReactMarkdown = dynamic(() => import('react-markdown'), { ssr: false })
import { X, ArrowLeft, BadgePercent, Check, CircleOff, Loader2, Mars, NonBinary, Venus, type LucideIcon } from 'lucide-react'
import { Spinner } from '@/components/ui/spinner'
import { toast } from 'sonner'
import { applyCoupon } from '@/lib/events/coupons'
import { fireConfetti } from '@/components/ui/confetti-burst'
import { isChoiceFieldType, sumPackageAmountPaise, hasSpotBudget, resolveTierAvailability, type AdditionalField, type EventPackage } from '@/types/event'
import { dobError, requiresGuardianConsent } from '@/lib/utils/age'
import { formatRupees, priceLabel as priceOf } from '@/lib/utils/money'
import { reportFormError, type FieldError as StepProblem } from '@/lib/utils/form-errors'
import { PHONE_DIGITS, PHONE_PATTERN } from '@/lib/utils/phone'
import { useBodyScrollLock } from '@/hooks/use-body-scroll-lock'
import clsx from 'clsx'

// Razorpay checkout global — loaded via CDN Script below
declare global {
  interface Window {
    // justification: third-party Razorpay checkout SDK loaded from CDN
    Razorpay: new (options: Record<string, unknown>) => { open(): void }
  }
}

type Gender = 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY'

// `short` is what fits when the four sit on one row of a phone; `label` is
// what a screen reader hears.
const GENDER_OPTIONS: { value: Gender; label: string; short: string; Icon: LucideIcon }[] = [
  { value: 'MALE',              label: 'Male',              short: 'Male',      Icon: Mars },
  { value: 'FEMALE',            label: 'Female',            short: 'Female',    Icon: Venus },
  { value: 'OTHER',             label: 'Other',             short: 'Other',     Icon: NonBinary },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say', short: 'No answer', Icon: CircleOff },
]

/**
 * The form is walked in steps, like an app's onboarding: who you are, what you
 * are choosing for this event, then the declarations and the commit. `event`
 * is dropped when a run has no packages, no price to discount and no custom
 * questions — a step with nothing in it is not a step.
 */
type StepId = 'you' | 'event' | 'confirm'

/** Fields that live on a step other than `event`, for sending an error to its step. */
const STEP_OF_FIELD: Record<string, StepId> = {
  fullName: 'you',
  dateOfBirth: 'you',
  gender: 'you',
  contactNumber: 'you',
  emergencyContactNumber: 'you',
  agreedTerms: 'confirm',
  agreedPolicies: 'confirm',
  agreedGuardian: 'confirm',
  agreedSafety: 'confirm',
}

// 16px on phones: anything smaller makes iOS Safari zoom the page on focus.
const inputBase =
  'bg-white/6 border border-white/15 rounded-lg px-4 min-h-11 py-2.5 text-white text-base sm:text-sm placeholder:text-white/25 focus:outline-none focus:border-stride-yellow-accent/70 focus:bg-white/10 transition-colors w-full'

const fieldLabel = 'block text-white/75 text-sm font-medium mb-1.5'

/**
 * Links an admin writes into the event terms (a full T&C document, say) open in
 * a new tab, so following one never throws away a half-filled form.
 */
const TERMS_MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children }) => (
    <a href={href} target='_blank' rel='noopener noreferrer'>
      {children}
    </a>
  ),
}

const STEP_HEADINGS: Record<StepId, { title: (inviteOnly: boolean) => string; hint: (inviteOnly: boolean, organiser: string) => string }> = {
  you: {
    title: (inviteOnly) => (inviteOnly ? 'Apply to join' : 'Tell us about you'),
    hint: (inviteOnly, organiser) => (inviteOnly ? `Free to apply. ${organiser} reviews every application.` : 'Quick details to join the experience.'),
  },
  event: {
    title: () => 'For this event',
    hint: () => 'Pick what applies to you.',
  },
  confirm: {
    title: () => 'Check and confirm',
    hint: (inviteOnly) => (inviteOnly ? 'One last look before you apply.' : 'One last look before you’re in.'),
  },
}

const checkboxBase = 'mt-0.5 accent-stride-yellow-accent w-4 h-4 shrink-0'
const inputErrorBorder = 'border-red-500/60 focus:border-red-500/60'

// Section heading inside the modal — plain and readable. Deliberately not the
// mono/uppercase/tracked treatment: at 10px it was the least legible label in a
// dialog whose whole job is informed consent.
const sectionHeading = 'text-white text-sm font-semibold'

// Markdown rendered inside the modal. prose-sm matches every other markdown
// block in the app (the previous `prose-xs` isn't a real typography size, so the
// terms silently rendered at prose *default* — 16px with 1.75 leading — and the
// per-element overrides were fighting it). Headings are capped near body size so
// an admin's `##` can't out-shout the modal's own headings, and links are
// underlined rather than distinguished by colour alone.
const termsProse =
  'prose prose-invert prose-sm max-w-none ' +
  'prose-p:text-white/85 prose-p:leading-relaxed prose-p:my-2 ' +
  'prose-headings:text-white prose-headings:font-semibold prose-headings:text-[13px] prose-headings:mt-4 prose-headings:mb-1.5 ' +
  'prose-a:text-stride-yellow-accent prose-a:underline prose-a:underline-offset-2 ' +
  'prose-strong:text-white prose-li:text-white/85 prose-li:my-0.5 ' +
  'prose-ul:my-2 prose-ol:my-2 prose-hr:border-white/10 ' +
  '[&_ul>li::marker]:text-stride-yellow-accent [&_ol>li::marker]:text-stride-yellow-accent ' +
  '[&>*:first-child]:mt-0 [&>*:last-child]:mb-0'

// Treat the scroll position as "at the end" a few px early — sub-pixel layout
// means scrollTop often lands just short of the exact bottom.
const SCROLL_END_SLOP_PX = 8

// Below this many spots left, a package says so. Mirrors the event page's own
// "Hurry!" threshold so the two surfaces agree on what counts as scarce.
const PACKAGE_SCARCITY_THRESHOLD = 10

// Per-field validators — shared by live (blur/change) validation and the
// submit-time backstop. Return a message, or null when valid.
const validateFullName = (v: string) =>
  v.trim().length < 2 ? 'Please enter your full name' : null
const validateDob = (v: string) => dobError(v)
const validatePhone = (v: string) =>
  !PHONE_PATTERN.test(v) ? `Enter a valid ${PHONE_DIGITS}-digit number (digits only)` : null
// Emergency number is valid only if well-formed AND different from the
// primary contact.
const validateEmergency = (v: string, contact: string) =>
  validatePhone(v) ?? (v === contact ? 'Emergency number must be different from your contact number' : null)

/**
 * Errors for numbers prefilled from the profile. Older registrations accepted
 * 11 digits, so a returning runner can arrive with a number that is no longer
 * valid — flag it the moment the form opens rather than at submit.
 */
function prefilledPhoneErrors(contact: string, emergency: string): Record<string, string> {
  const errors: Record<string, string> = {}
  const contactError = contact ? validatePhone(contact) : null
  const emergencyError = emergency ? validateEmergency(emergency, contact) : null
  if (contactError) errors.contactNumber = contactError
  if (emergencyError) errors.emergencyContactNumber = emergencyError
  return errors
}

function validateCustomField(field: AdditionalField, raw: string): string | null {
  const v = raw.trim()
  if (field.required && !v) return `Please answer: ${field.label}`
  if (!v) return null
  if (field.type === 'number' && Number.isNaN(Number(v))) return `"${field.label}" must be a number`
  if (field.type === 'link') {
    try { new URL(v) } catch { return `"${field.label}" must start with http:// or https://` }
  }
  // Choice answers must come from the event's own option list. The inputs make
  // that true already; this catches a stale form after an admin edits options.
  if (isChoiceFieldType(field.type) && !(field.options ?? []).includes(v)) {
    return `Please pick one of the listed options for "${field.label}"`
  }
  return null
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null
  return <p className='text-red-400 text-[11px] mt-1.5'>{msg}</p>
}

/**
 * Spots left on a package, or null when it carries no budget (packages authored
 * before spots existed — those register against total event capacity alone).
 */
function spotsLeftFor(pkg: EventPackage, taken: Record<string, number>): number | null {
  if (!hasSpotBudget(pkg)) return null
  return Math.max(0, (pkg.spotsTotal ?? 0) - (taken[pkg.id] ?? 0))
}

function defaultPackageSelection(
  packages: EventPackage[],
  enabled: boolean,
  multiSelect: boolean,
  taken: Record<string, number>,
  progressive: boolean,
): string[] {
  if (!enabled || multiSelect) return []
  // The first tier the runner may actually pick. Under progressive pricing that
  // is the one tier currently open, not simply the first with spots left.
  const open = new Set(
    resolveTierAvailability(packages, taken, progressive).filter(t => t.selectable).map(t => t.id)
  )
  const first = packages.find(pkg => open.has(pkg.id))
  return first ? [first.id] : []
}

type Props = {
  open: boolean
  onClose: () => void
  eventId: string
  pricePaise: number
  initial: {
    fullName: string | null
    dateOfBirth: string | null
    gender: string | null
    contactNumber: string | null
    emergencyContactNumber: string | null
    /** Whether the runner already opted in to marketing email — pre-ticks the box. */
    marketingOptIn: boolean
  }
  additionalFields?: AdditionalField[]
  termsAndConditions?: string | null
  /** Whether the event-terms checkbox starts ticked. Set per event by an admin. */
  termsPrechecked?: boolean
  /** Priced tiers. Only meaningful when packagesEnabled. */
  packages?: EventPackage[]
  packagesEnabled?: boolean
  packagesMultiSelect?: boolean
  /** Opens one tier at a time — see resolveTierAvailability. */
  packagesProgressive?: boolean
  /**
   * Spots already taken per package id. Drives the "N left" hint and disables
   * sold-out tiers. Advisory only — register_for_event re-checks every budget
   * under a row lock, so a stale count here can't oversell anything.
   */
  packageSpotsTaken?: Record<string, number>
  razorpayKeyId?: string
  /** Needed for the redirect — the register route echoes it back, but only on success. */
  eventSlug?: string
  /**
   * Submitting is an APPLICATION, not a registration. No payment, no packages,
   * and the runner is told plainly that a spot isn't guaranteed.
   */
  inviteOnly?: boolean
  /** Who runs the event, as named in the invite-only copy. */
  organiser?: string
}

/**
 * The registration form as a stepped flow. Slay Run Club events only for now:
 * Stride events still open ParticipantDetailsModal, which this was forked from
 * and will replace once the stepped flow is signed off. Until then a change to
 * the registration rules has to be made in both files.
 */
export function ParticipantDetailsSteppedModal({ open, onClose, eventId, eventSlug, pricePaise, initial, additionalFields = [], termsAndConditions, termsPrechecked = true, packages = [], packagesEnabled = false, packagesMultiSelect = false, packagesProgressive = false, packageSpotsTaken = {}, razorpayKeyId, inviteOnly = false, organiser = 'Stride' }: Props) {
  const router = useRouter()

  const [fullName, setFullName] = useState(initial.fullName ?? '')
  const [dateOfBirth, setDateOfBirth] = useState(initial.dateOfBirth ?? '')
  const [gender, setGender] = useState<Gender | ''>(
    (initial.gender as Gender) ?? ''
  )
  const [contactNumber, setContactNumber] = useState(initial.contactNumber ?? '')
  const [emergencyContactNumber, setEmergencyContactNumber] = useState(initial.emergencyContactNumber ?? '')
  const [customResponses, setCustomResponses] = useState<Record<string, string>>(
    () => Object.fromEntries(additionalFields.map(f => [f.id, '']))
  )
  // Single-select defaults to the first package that still has spots, so the
  // common path is one tap and a sold-out first tier doesn't pre-select a choice
  // the server would immediately reject. Multi-select starts empty — pre-ticking
  // something they'd be charged for isn't a default we get to make for them.
  const [selectedPackageIds, setSelectedPackageIds] = useState<string[]>(
    () => defaultPackageSelection(packages, packagesEnabled, packagesMultiSelect, packageSpotsTaken, packagesProgressive)
  )
  // Terms scroll state. `atEnd` is transient and drives the fade at the bottom
  // edge (scroll back up and there genuinely is more below again); `read` is
  // sticky and drives the header's confirmation. Both start true when the terms
  // are short enough not to scroll, so the UI never asks for a scroll that
  // isn't possible.
  const [termsAtEnd, setTermsAtEnd] = useState(false)
  const [termsRead, setTermsRead] = useState(false)
  // Pre-ticked by club decision; the runner can still untick either, which
  // blocks submit. Guardian consent is never pre-ticked — it is a parent's
  // declaration, not the runner's.
  const [agreedPolicies, setAgreedPolicies] = useState(true)
  const [agreedTerms, setAgreedTerms] = useState(termsPrechecked)
  const [agreedGuardian, setAgreedGuardian] = useState(false)
  const [agreedSafety, setAgreedSafety] = useState(true)
  // Optional and unticked unless they already said yes — consent to marketing
  // email has to be an affirmative act, never a default (DPDP s.6). Unticking
  // it here doesn't revoke an existing opt-in either: the register route only
  // ever turns it on, and revoking lives on the profile and the unsubscribe link.
  const [marketingOptIn, setMarketingOptIn] = useState(initial.marketingOptIn)
  // Only the form scrolls while the modal is open, never the page behind it.
  useBodyScrollLock(open)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const scrollArea = useRef<HTMLDivElement>(null)
  // ── Coupon ──
  // `appliedCoupon` is what the validate endpoint confirmed. It is display state
  // only: the code is re-resolved server-side at submit, so a coupon revoked
  // while this modal sits open is refused there rather than honoured here.
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; percent: number } | null>(null)
  const [couponError, setCouponError] = useState<string | null>(null)
  const [couponChecking, setCouponChecking] = useState(false)

  // Live validation — a field validates on blur once it's dirty (the user
  // actually typed in it), and re-validates on every change while it has an
  // error so the message clears the moment the input becomes valid.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>(
    () => prefilledPhoneErrors(initial.contactNumber ?? '', initial.emergencyContactNumber ?? '')
  )
  const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({})

  function setFieldError(key: string, msg: string | null) {
    setFieldErrors(prev => {
      const next = { ...prev }
      if (msg) next[key] = msg
      else delete next[key]
      return next
    })
  }
  function markFieldDirty(key: string) {
    setDirtyFields(prev => (prev[key] ? prev : { ...prev, [key]: true }))
  }


  // Measured on attach rather than in an effect — terms that fit without
  // scrolling are already fully read.
  function measureTerms(el: HTMLDivElement | null) {
    if (el && el.scrollHeight - el.clientHeight <= SCROLL_END_SLOP_PX) {
      setTermsAtEnd(true)
      setTermsRead(true)
    }
  }
  function handleTermsScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight <= SCROLL_END_SLOP_PX
    setTermsAtEnd(atEnd)
    if (atEnd) setTermsRead(true)
  }

  // With packages the amount depends on what's selected, so it's derived rather
  // than taken from the pricePaise prop. This total is for DISPLAY only — the
  // server recomputes it from the event's own package rows and never trusts
  // anything the client sends about money.
  const hasPackages = !inviteOnly && packagesEnabled && packages.length > 0

  // A bad number keeps the submit button disabled until it's fixed — the inline
  // error under the field says what's wrong.
  const hasPhoneError = Boolean(fieldErrors.contactNumber || fieldErrors.emergencyContactNumber)

  // Which tiers may be picked right now, keyed by id. Computed with the very
  // same function the register route enforces with, so the modal can never
  // offer something the server would turn away.
  const tierState = useMemo(() => {
    const byId = new Map<string, { selectable: boolean; soldOut: boolean }>()
    for (const tier of resolveTierAvailability(packages, packageSpotsTaken, packagesProgressive)) {
      byId.set(tier.id, { selectable: tier.selectable, soldOut: tier.soldOut })
    }
    return byId
  }, [packages, packageSpotsTaken, packagesProgressive])
  const selectedPackages = hasPackages
    ? packages.filter(pkg => selectedPackageIds.includes(pkg.id))
    : []
  const subtotalPaise = hasPackages ? sumPackageAmountPaise(selectedPackages) : pricePaise

  // What the runner actually pays. A redeemed coupon comes off here, which is why
  // a 100% code flips `isPaid` to false: the Razorpay script never loads and the
  // button offers to confirm rather than to charge, matching what the register
  // route will do when the total reaches zero.
  //
  // Display only. The register route re-resolves the code and recomputes this
  // itself; nothing from here is trusted.
  const totalPaise = appliedCoupon
    ? applyCoupon(subtotalPaise, appliedCoupon.percent).payablePaise
    : subtotalPaise

  // Applying is always free, whatever the event's stored price says — so the
  // Razorpay script never loads and the button never offers to charge.
  const isPaid = !inviteOnly && totalPaise > 0

  // Deliberately NOT gated on the event's `coupons_enabled` column.
  //
  // That flag lives on the event row, so it is baked into this page's cached
  // render — and coupons are added AFTER an event is first saved, which meant
  // the box stayed hidden for anyone holding a payload prefetched before the
  // codes existed. Showing it whenever there is something to discount takes
  // the decision off the cached path entirely.
  //
  // Nothing is loosened by this: findActiveCoupon still refuses every code on
  // an event with coupons switched off, and reports it with the same message
  // as a code that does not exist.
  const canUseCoupon = !inviteOnly && subtotalPaise > 0

  const hasTerms = !!termsAndConditions && termsAndConditions.trim().length > 0

  function togglePackage(id: string) {
    setSelectedPackageIds(prev => {
      if (!packagesMultiSelect) return [id]
      return prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    })
    setFieldError('packages', null)
  }

  // Guardian-consent checkbox appears only once a plausible date of birth is on
  // the form AND it belongs to someone under 18. An empty field, a partial entry
  // or a nonsense year (the native picker opens on the current one, which
  // computes to age 0) all count as "not set" and keep the checkbox hidden.
  const isMinor = requiresGuardianConsent(dateOfBirth)

  // Reset state when modal closes
  useEffect(() => {
    if (!open) {
      setError(null)
      setLoading(false)
      setStepIndex(0)
      setAgreedPolicies(true)
      setAgreedTerms(termsPrechecked)
      setAgreedGuardian(false)
      setAgreedSafety(true)
      setMarketingOptIn(initial.marketingOptIn)
      setFieldErrors({})
      setDirtyFields({})
      setCouponInput('')
      setAppliedCoupon(null)
      setCouponError(null)
      setCouponChecking(false)
      // Back to the default selection, not to whatever they last picked — a
      // reopened modal should read the same as a fresh one.
      setSelectedPackageIds(
        defaultPackageSelection(packages, packagesEnabled, packagesMultiSelect, packageSpotsTaken, packagesProgressive)
      )
    }
    // packages is a fresh array identity on every server render of the parent, so
    // it's intentionally not a dependency — only `open` should drive this reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Esc key to close
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !loading) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, loading, onClose])

  // Portal target — guard against SSR where document is undefined
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  if (!open || !mounted) return null

  // ── Coupon ────────────────────────────────────────────────────────────────
  // Nothing here decides anything. The endpoint confirms the code is live and
  // returns what it would take off; the register route re-resolves it at submit
  // and that is the number that reaches Razorpay. This exists so the runner can
  // see the discount before committing.
  async function handleApplyCoupon() {
    const code = couponInput.trim()
    if (!code || couponChecking) return

    setCouponChecking(true)
    setCouponError(null)
    try {
      const res = await fetch('/api/events/coupon/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, code, selectedPackageIds }),
      })
      const data = await res.json().catch(() => null)

      if (!res.ok || !data?.valid) {
        setAppliedCoupon(null)
        setCouponError(data?.error ?? 'This coupon is not valid.')
        return
      }

      setAppliedCoupon({ code: data.code, percent: data.percent })
      setCouponInput('')
      // Deliberately not awaited: the burst is decoration, and the discount is
      // already on screen by the time it draws.
      void fireConfetti()
      toast.success(`${data.code} applied \u2014 ${data.percent}% off`)
    } catch {
      setAppliedCoupon(null)
      setCouponError('Could not check that coupon. Please try again.')
    } finally {
      setCouponChecking(false)
    }
  }

  function handleRemoveCoupon() {
    setAppliedCoupon(null)
    setCouponError(null)
    setCouponInput('')
  }

  // ── Steps ─────────────────────────────────────────────────────────────────
  const hasEventStep = hasPackages || canUseCoupon || additionalFields.length > 0
  const commitLabel = isPaid ? 'Confirm & pay' : inviteOnly ? 'Confirm & apply' : 'Confirm'
  const steps: { id: StepId; label: string }[] = [
    { id: 'you', label: 'Basics' },
    ...(hasEventStep ? [{ id: 'event' as const, label: 'Event' }] : []),
    { id: 'confirm', label: commitLabel },
  ]
  const activeIndex = Math.min(stepIndex, steps.length - 1)
  const step = steps[activeIndex].id
  const isLastStep = activeIndex === steps.length - 1

  function showStep(index: number) {
    setStepIndex(index)
    scrollArea.current?.scrollTo({ top: 0 })
  }

  /**
   * The single failure path. Keeps the persistent messages (banner + inline text
   * under the control) and adds a toast plus a scroll-to-focus on the offending
   * field. The field may sit on another step — a server rejection of a package
   * arrives while the runner is on the last one — so that step is shown first.
   */
  function fail(message: string, field?: string) {
    setError(message)
    if (field) setFieldError(field, message)

    const target = field ? steps.findIndex(s => s.id === (STEP_OF_FIELD[field] ?? 'event')) : -1
    if (target !== -1 && target !== activeIndex) {
      setStepIndex(target)
      // Next frame: the field has to be on screen before it can be scrolled to.
      requestAnimationFrame(() => reportFormError({ message, field }))
      return
    }
    reportFormError({ message, field })
  }

  /** The first thing wrong on a step, or null. Same validators as the live checks. */
  function stepProblem(id: StepId): StepProblem | null {
    if (id === 'you') {
      const checks: [field: string, message: string | null][] = [
        ['fullName', validateFullName(fullName)],
        ['dateOfBirth', validateDob(dateOfBirth)],
        ['gender', gender ? null : 'Please select your gender'],
        ['contactNumber', validatePhone(contactNumber)],
        ['emergencyContactNumber', validateEmergency(emergencyContactNumber, contactNumber)],
      ]
      for (const [field, message] of checks) if (message) return { message, field }
      return null
    }

    if (id === 'event') {
      if (hasPackages && selectedPackageIds.length === 0) {
        return { message: packagesMultiSelect ? 'Please choose at least one package' : 'Please choose a package', field: 'packages' }
      }
      // A tier can sell out while the modal is open. The server re-checks under a
      // lock either way; catching it here saves a round trip and names the tier.
      const unavailable = packages.find(pkg =>
        selectedPackageIds.includes(pkg.id) && !(tierState.get(pkg.id)?.selectable ?? true)
      )
      if (unavailable) {
        const isSoldOut = tierState.get(unavailable.id)?.soldOut ?? false
        return {
          message: isSoldOut
            ? `"${unavailable.name}" is sold out — please pick another package.`
            : `"${unavailable.name}" isn't open right now — please pick another package.`,
          field: 'packages',
        }
      }
      for (const field of additionalFields) {
        const message = validateCustomField(field, customResponses[field.id] ?? '')
        if (message) return { message, field: field.id }
      }
      return null
    }

    if (hasTerms && !agreedTerms) return { message: 'Please agree to the event terms and conditions', field: 'agreedTerms' }
    if (!agreedPolicies) return { message: 'Please agree to the Privacy Policy and Terms of Service', field: 'agreedPolicies' }
    if (isMinor && !agreedGuardian) return { message: 'Please confirm you have your guardian’s consent to attend', field: 'agreedGuardian' }
    if (!agreedSafety) return { message: 'Please confirm the medical fitness declaration to continue', field: 'agreedSafety' }
    return null
  }

  /** The first problem on any step before `end`, checked in order. */
  function problemBefore(end: number): StepProblem | null {
    for (const { id } of steps.slice(0, end)) {
      const problem = stepProblem(id)
      if (problem) return problem
    }
    return null
  }

  /**
   * Back is always free. Forward — by Continue or by tapping a later step —
   * only once every step in between is complete, so nobody reaches the commit
   * button with a blank behind them.
   */
  function goToStep(target: number) {
    setError(null)
    const problem = target > activeIndex ? problemBefore(target) : null
    if (problem) return fail(problem.message, problem.field)
    showStep(target)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    // Enter in a field, or the Continue button: advance rather than submit.
    if (!isLastStep) return goToStep(activeIndex + 1)

    setError(null)
    const problem = problemBefore(steps.length)
    if (problem) return fail(problem.message, problem.field)

    setLoading(true)
    try {
      const res = await fetch('/api/events/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          fullName: fullName.trim(),
          dateOfBirth,
          gender,
          contactNumber: contactNumber.trim(),
          emergencyContactNumber: emergencyContactNumber.trim(),
          // Submitting is the acceptance: the notice under the terms says so.
          acceptedTerms: hasTerms ? agreedTerms : undefined,
          customResponses,
          // Ids only. The server looks up each one on the event and sums the
          // amounts itself — sending prices from here would be a price the
          // client got to choose.
          selectedPackageIds,
          // The code only, for the same reason. The register route resolves the
          // percentage and re-checks the coupon is still live.
          couponCode: appliedCoupon?.code,
          marketingOptIn,
        }),
      })
      const data = await res.json()

      if (!res.ok) {
        // The route names the offending control: `field` for the package list,
        // `fieldId` for a custom question. Either one gets scrolled into view.
        fail(data.error ?? 'Registration failed', data.field ?? data.fieldId)
        setLoading(false)
        return
      }

      // Free registration, or an invite-only application. Both land on the
      // confirmation page — it renders the "awaiting a decision" state for an
      // application and the ticket for a confirmed registration.
      if (!data.razorpayOrderId) {
        router.push(`/events/${data.slug ?? eventSlug}/confirmation/${data.registrationId}`)
        return
      }

      // Paid event — open Razorpay
      const rzp = new window.Razorpay({
        key: razorpayKeyId ?? '',
        amount: data.amount,
        currency: data.currency,
        name: 'Stride Run Club',
        description: data.eventName ?? 'Event Registration',
        order_id: data.razorpayOrderId,
        handler: async (response: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          setLoading(true)
          try {
            const verifyRes = await fetch('/api/events/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                registrationId: data.registrationId,
              }),
            })
            const verifyData = await verifyRes.json()
            if (verifyRes.ok && verifyData.success) {
              router.push(`/events/${data.slug}/confirmation/${data.registrationId}`)
            } else {
              fail(verifyData.error ?? 'Payment verification failed. Please contact support.')
              setLoading(false)
            }
          } catch {
            fail('Verification error. Please contact support.')
            setLoading(false)
          }
        },
        prefill: { name: fullName.trim(), email: data.userEmail, contact: contactNumber.trim() },
        // The page's own accent, so checkout matches a Slay event as well as a Stride one.
        theme: { color: getComputedStyle(document.body).getPropertyValue('--color-stride-yellow-accent').trim() },
        modal: {
          ondismiss: () => setLoading(false),
        },
      })
      rzp.open()
    } catch {
      fail('Something went wrong. Please try again.')
      setLoading(false)
    }
  }

  return createPortal(
    <>
      {isPaid && (
        <Script src='https://checkout.razorpay.com/v1/checkout.js' strategy='lazyOnload' />
      )}
      <div
        className='fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-copy-black/70 backdrop-blur-sm sm:px-4 sm:py-6'
        onClick={() => !loading && onClose()}
      >
        <div
          role='dialog'
          aria-modal='true'
          aria-labelledby='registration-title'
          onClick={e => e.stopPropagation()}
          className='relative flex w-full max-h-[calc(100dvh-3rem)] flex-col overflow-hidden rounded-t-2xl border border-white/12 bg-stride-purple-primary shadow-2xl shadow-black/60 sm:max-w-md sm:rounded-2xl'
        >
            {/* Header */}
            <div className='shrink-0 px-6 pt-5 pb-4 border-b border-white/10'>
              <div className='flex items-start justify-between gap-3'>
                <div className='min-w-0'>
                  <h2 id='registration-title' className='text-white font-bold text-xl leading-tight'>
                    {STEP_HEADINGS[step].title(inviteOnly)}
                  </h2>
                  <p className='text-white/55 text-sm mt-1 leading-snug'>
                    {STEP_HEADINGS[step].hint(inviteOnly, organiser)}
                  </p>
                </div>
                <button
                  type='button'
                  onClick={onClose}
                  disabled={loading}
                  className='shrink-0 size-11 -mr-3 -mt-2 rounded-lg text-white/50 hover:text-white hover:bg-white/8 transition-colors flex items-center justify-center disabled:opacity-40'
                  aria-label='Close'
                >
                  <X size={18} />
                </button>
              </div>

              {/* Steps — a progress rail you can also tap. */}
              <ol className='mt-4 flex gap-2'>
                {steps.map((s, index) => {
                  const current = index === activeIndex
                  const done = index < activeIndex
                  return (
                    <li key={s.id} className='min-w-0 flex-1'>
                      <button
                        type='button'
                        onClick={() => goToStep(index)}
                        disabled={loading}
                        aria-current={current ? 'step' : undefined}
                        className='group flex min-h-11 w-full flex-col justify-start gap-2 rounded-sm text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-stride-yellow-accent/60 disabled:cursor-not-allowed'
                      >
                        <span className={clsx('h-0.5 w-full rounded-full transition-colors', current || done ? 'bg-stride-yellow-accent' : 'bg-white/15')} />
                        <span className={clsx('flex items-center gap-1.5 text-xs font-medium transition-colors', current ? 'text-white' : done ? 'text-white/70 group-hover:text-white' : 'text-white/45 group-hover:text-white/70')}>
                          {done
                            ? <Check size={12} className='shrink-0 text-stride-yellow-accent' aria-hidden='true' />
                            : <span className='font-mono tabular-nums'>{index + 1}</span>}
                          <span className='truncate'>{s.label}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>

            {/* noValidate: the steps validate themselves, and a `required` input
                on a step that is not showing would block submit with a browser
                bubble that has nowhere to appear. */}
            <form onSubmit={handleSubmit} noValidate className='flex min-h-0 flex-1 flex-col'>
            <div ref={scrollArea} className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5'>

            {/* ── Step: basics ── */}
            <div hidden={step !== 'you'} className='slay-step space-y-4'>

            {/* Full name */}
            <div>
              <label className={fieldLabel}>Full name *</label>
              <input
                type='text'
                data-field='fullName'
                value={fullName}
                onChange={e => {
                  setFullName(e.target.value)
                  markFieldDirty('fullName')
                  if (fieldErrors.fullName) setFieldError('fullName', validateFullName(e.target.value))
                }}
                onBlur={() => { if (dirtyFields.fullName) setFieldError('fullName', validateFullName(fullName)) }}
                placeholder='Your full name'
                className={`${inputBase} ${fieldErrors.fullName ? inputErrorBorder : ''}`}
                required
              />
              <FieldError msg={fieldErrors.fullName} />
            </div>

            {/* Date of birth */}
            <div className='min-w-0'>
              <label className={fieldLabel}>Date of birth *</label>
              <input
                type='date'
                data-field='dateOfBirth'
                value={dateOfBirth}
                onChange={e => {
                  setDateOfBirth(e.target.value)
                  markFieldDirty('dateOfBirth')
                  if (fieldErrors.dateOfBirth) setFieldError('dateOfBirth', validateDob(e.target.value))
                }}
                onBlur={() => { if (dirtyFields.dateOfBirth) setFieldError('dateOfBirth', validateDob(dateOfBirth)) }}
                max={new Date().toISOString().split('T')[0]}
                className={`${inputBase} scheme-dark date-input-fix ${fieldErrors.dateOfBirth ? inputErrorBorder : ''}`}
                required
              />
              <FieldError msg={fieldErrors.dateOfBirth} />
            </div>

            {/* Gender */}
            <div>
              <label className={fieldLabel}>Gender *</label>
              <div data-field='gender' tabIndex={-1} className='grid grid-cols-4 gap-2'>
                {GENDER_OPTIONS.map(opt => {
                  const active = gender === opt.value
                  return (
                    <button
                      key={opt.value}
                      type='button'
                      onClick={() => { setGender(opt.value); setFieldError('gender', null) }}
                      aria-pressed={active}
                      aria-label={opt.label}
                      className={clsx(
                        'flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg border px-1 text-xs font-medium whitespace-nowrap transition-colors',
                        active
                          ? 'border-stride-yellow-accent bg-stride-yellow-accent/12 text-stride-yellow-accent'
                          : 'border-white/15 bg-white/6 text-white/70 hover:border-white/30 hover:text-white',
                      )}
                    >
                      <opt.Icon size={18} aria-hidden='true' />
                      {opt.short}
                    </button>
                  )
                })}
              </div>
              <FieldError msg={fieldErrors.gender} />
            </div>

            {/* Contact number */}
            <div>
              <label className={fieldLabel}>Contact number *</label>
              <input
                type='tel'
                data-field='contactNumber'
                value={contactNumber}
                onChange={e => {
                  const v = e.target.value.replace(/\D/g, '')
                  setContactNumber(v)
                  markFieldDirty('contactNumber')
                  if (fieldErrors.contactNumber) setFieldError('contactNumber', validatePhone(v))
                  // The "must differ" rule depends on this value too
                  if (fieldErrors.emergencyContactNumber) {
                    setFieldError('emergencyContactNumber', validateEmergency(emergencyContactNumber, v))
                  }
                }}
                onBlur={() => { if (dirtyFields.contactNumber) setFieldError('contactNumber', validatePhone(contactNumber)) }}
                placeholder='9876543210'
                inputMode='numeric'
                pattern='\d*'
                maxLength={PHONE_DIGITS}
                className={`${inputBase} ${fieldErrors.contactNumber ? inputErrorBorder : ''}`}
                required
              />
              <FieldError msg={fieldErrors.contactNumber} />
            </div>

            {/* Emergency contact number */}
            <div>
              <label className={fieldLabel}>Emergency contact number *</label>
              <input
                type='tel'
                data-field='emergencyContactNumber'
                value={emergencyContactNumber}
                onChange={e => {
                  const v = e.target.value.replace(/\D/g, '')
                  setEmergencyContactNumber(v)
                  markFieldDirty('emergencyContactNumber')
                  if (fieldErrors.emergencyContactNumber) setFieldError('emergencyContactNumber', validateEmergency(v, contactNumber))
                }}
                onBlur={() => {
                  if (dirtyFields.emergencyContactNumber) {
                    setFieldError('emergencyContactNumber', validateEmergency(emergencyContactNumber, contactNumber))
                  }
                }}
                placeholder='9876543210'
                inputMode='numeric'
                pattern='\d*'
                maxLength={PHONE_DIGITS}
                className={`${inputBase} ${fieldErrors.emergencyContactNumber ? inputErrorBorder : ''}`}
                required
              />
              <FieldError msg={fieldErrors.emergencyContactNumber} />
            </div>

            </div>

            {/* ── Step: this event ── */}
            <div hidden={step !== 'event'} className='slay-step space-y-4 [&>*:first-child]:mt-0 [&>*:first-child]:border-t-0 [&>*:first-child]:pt-0'>

            {/* Package selection — the runner builds their own total here */}
            {hasPackages && (
              <div className='pt-5 mt-2 border-t border-white/10'>
                <h3 className={sectionHeading}>
                  Choose your package <span className='text-stride-yellow-accent'>*</span>
                </h3>
                <p className='text-white/40 text-[11px] mt-1 mb-3'>
                  {packagesMultiSelect
                    ? 'Pick as many as you like — you’ll pay the total.'
                    : 'Pick the one you want.'}
                </p>

                <div
                  role={packagesMultiSelect ? 'group' : 'radiogroup'}
                  aria-label='Event packages'
                  data-field='packages'
                  tabIndex={-1}
                  className='flex flex-col gap-2'
                >
                  {packages.map(pkg => {
                    const checked = selectedPackageIds.includes(pkg.id)
                    const left = spotsLeftFor(pkg, packageSpotsTaken)
                    const state = tierState.get(pkg.id)
                    const soldOut = state?.soldOut ?? left === 0
                    // Closed by progressive pricing reads exactly like sold out:
                    // greyed, unpickable, price still shown. Deliberately no
                    // explanation — a runner does not need the club's pricing
                    // mechanics narrated at them.
                    const disabled = !(state?.selectable ?? true)
                    return (
                      <label
                        key={pkg.id}
                        aria-disabled={disabled}
                        className={`flex items-start gap-2.5 min-h-11 px-3.5 py-3 rounded-lg border transition-colors ${
                          disabled
                            ? 'border-white/10 bg-white/3 cursor-not-allowed'
                            : 'border-white/15 bg-white/6 cursor-pointer hover:border-white/30 has-checked:border-stride-yellow-accent/70 has-checked:bg-stride-yellow-accent/10'
                        }`}
                      >
                        <input
                          type={packagesMultiSelect ? 'checkbox' : 'radio'}
                          name={packagesMultiSelect ? `package-${pkg.id}` : 'event-package'}
                          value={pkg.id}
                          checked={checked}
                          disabled={disabled}
                          onChange={() => togglePackage(pkg.id)}
                          className='accent-stride-yellow-accent w-4 h-4 shrink-0 mt-0.5 disabled:opacity-40'
                        />
                        <span className={`min-w-0 flex-1 ${disabled ? 'opacity-45' : ''}`}>
                          <span className='flex items-baseline justify-between gap-3'>
                            <span className='text-white/90 text-sm font-medium'>{pkg.name}</span>
                            <span className='text-white text-sm font-semibold font-mono shrink-0'>
                              {priceOf(pkg.amountPaise)}
                            </span>
                          </span>
                          {/* Spots are shown once a tier is genuinely scarce, or
                              when it's gone. A cheerful "40 left" on an empty run
                              is noise; "3 left" is the thing worth saying. */}
                          {soldOut ? (
                            <span className='block mt-1 text-red-400/90 text-[11px] font-semibold'>Sold out</span>
                          ) : left !== null && left <= PACKAGE_SCARCITY_THRESHOLD ? (
                            <span className='block mt-1 text-stride-yellow-accent text-[11px] font-semibold tabular-nums'>
                              Only {left} {left === 1 ? 'spot' : 'spots'} left
                            </span>
                          ) : null}
                          {pkg.details.trim() && (
                            <span className={`block mt-1.5 ${termsProse}`}>
                              <ReactMarkdown>{pkg.details}</ReactMarkdown>
                            </span>
                          )}
                        </span>
                      </label>
                    )
                  })}
                </div>

                <FieldError msg={fieldErrors.packages} />

                {/* The confirmation of what they're about to be charged. */}
                <div className='flex items-center justify-between gap-3 mt-3 pt-3 border-t border-white/10'>
                  <span className='text-white/60 text-sm'>
                    {selectedPackages.length > 1 ? `Total · ${selectedPackages.length} packages` : 'Total'}
                  </span>
                  {/* Picking a package is required, so an empty selection is not a
                      free registration — showing "Free" here misled people. */}
                  {selectedPackages.length === 0 ? (
                    <span className='text-white/50 text-sm text-right'>Select a package to see what you pay</span>
                  ) : (
                    <span className='flex items-baseline gap-2'>
                      {appliedCoupon && (
                        <span className='text-white/35 text-sm font-mono line-through'>{priceOf(subtotalPaise)}</span>
                      )}
                      <span className='text-white font-bold text-lg font-mono'>{priceOf(totalPaise)}</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* ── Coupon ──────────────────────────────────────────────────────
                Outside the packages block on purpose: a flat-price run can take
                a coupon just as well as a tiered one. Hidden only when there is
                nothing to discount — see canUseCoupon. */}
            {canUseCoupon && (
              <div className='pt-5 mt-2 border-t border-white/10' data-field='couponCode'>
                {appliedCoupon ? (
                  <div className='rounded-xl border border-stride-yellow-accent/35 bg-stride-yellow-accent/8 p-3.5'>
                    <div className='flex items-center justify-between gap-3'>
                      <div className='flex items-center gap-2 min-w-0'>
                        <BadgePercent size={15} className='text-stride-yellow-accent shrink-0' aria-hidden='true' />
                        <span className='font-mono text-sm font-bold text-white tracking-wide truncate'>
                          {appliedCoupon.code}
                        </span>
                        <span className='text-stride-yellow-accent text-xs font-semibold shrink-0'>
                          {appliedCoupon.percent}% off
                        </span>
                      </div>
                      <button
                        type='button'
                        onClick={handleRemoveCoupon}
                        disabled={loading}
                        className='text-white/40 hover:text-white text-xs underline min-h-11 px-1 shrink-0 disabled:opacity-40'
                      >
                        Remove
                      </button>
                    </div>

                    {/* Stated in full rather than as one number, so nobody has to
                        work out what came off. */}
                    <dl className='mt-3 pt-3 border-t border-white/12 flex flex-col gap-1.5 text-sm'>
                      <div className='flex items-center justify-between gap-3'>
                        <dt className='text-white/50'>Before discount</dt>
                        <dd className='text-white/70 font-mono'>{priceOf(subtotalPaise)}</dd>
                      </div>
                      <div className='flex items-center justify-between gap-3'>
                        <dt className='text-white/50'>Discount</dt>
                        <dd className='text-stride-yellow-accent font-mono'>
                          -{priceOf(subtotalPaise - totalPaise)}
                        </dd>
                      </div>
                      <div className='flex items-center justify-between gap-3 pt-1.5 border-t border-white/12'>
                        <dt className='text-white font-semibold'>You pay</dt>
                        <dd className='text-white font-bold font-mono text-base'>
                          {totalPaise === 0 ? 'Free' : priceOf(totalPaise)}
                        </dd>
                      </div>
                    </dl>

                    {totalPaise === 0 && (
                      <p className='text-white/50 text-xs mt-2.5'>
                        Nothing to pay — confirming will register you straight away.
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    <label htmlFor='couponCode' className={sectionHeading}>
                      Have a coupon?
                    </label>
                    <div className='flex gap-2 mt-2'>
                      <input
                        id='couponCode'
                        name='couponCode'
                        type='text'
                        value={couponInput}
                        onChange={(e) => { setCouponInput(e.target.value); setCouponError(null) }}
                        // Enter inside the form would submit the registration, which
                        // is not what pressing Enter on a coupon field should do.
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); void handleApplyCoupon() }
                        }}
                        placeholder='Enter code'
                        autoComplete='off'
                        autoCapitalize='characters'
                        spellCheck={false}
                        maxLength={40}
                        disabled={loading}
                        className={`${inputBase} font-mono uppercase`}
                      />
                      <button
                        type='button'
                        onClick={handleApplyCoupon}
                        disabled={loading || couponChecking || !couponInput.trim()}
                        className='min-h-11 shrink-0 rounded-md border border-white/20 bg-white/8 px-4 text-sm font-semibold text-white hover:bg-white/12 disabled:opacity-40 disabled:cursor-not-allowed transition-colors'
                      >
                        {couponChecking ? <Loader2 size={15} className='animate-spin' /> : 'Apply'}
                      </button>
                    </div>
                    {couponError && <FieldError msg={couponError} />}
                  </>
                )}
              </div>
            )}

            {/* Event-specific custom fields */}
            {additionalFields.length > 0 && (
              <div className='pt-5 mt-2 border-t border-white/10 space-y-4'>
                <h3 className={sectionHeading}>A few event questions</h3>
                {additionalFields.map(field => {
                  const err = fieldErrors[field.id]
                  const handleChange = (value: string) => {
                    setCustomResponses(prev => ({ ...prev, [field.id]: value }))
                    markFieldDirty(field.id)
                    if (fieldErrors[field.id]) setFieldError(field.id, validateCustomField(field, value))
                  }
                  const handleBlur = () => {
                    if (dirtyFields[field.id]) setFieldError(field.id, validateCustomField(field, customResponses[field.id] ?? ''))
                  }
                  const className = `${inputBase} ${err ? inputErrorBorder : ''}`
                  return (
                    // data-field: the register route reports a failing custom
                    // question by its id, and the controls inside don't carry it
                    // as a `name` — this wrapper is what focusField scrolls to.
                    <div key={field.id} data-field={field.id} tabIndex={-1}>
                      <label className={`${fieldLabel} wrap-break-word`}>
                        {field.label || 'Untitled'} {field.required && <span className='text-stride-yellow-accent'>*</span>}
                      </label>
                      {field.type === 'mcq' ? (
                        <div
                          role='radiogroup'
                          aria-label={field.label || 'Untitled'}
                          className='flex flex-col gap-2'
                        >
                          {(field.options ?? []).map(option => (
                            <label
                              key={option}
                              className='flex items-center gap-2.5 min-h-11 px-3.5 py-2 rounded-lg border border-white/15 bg-white/6 cursor-pointer hover:border-white/30 has-checked:border-stride-yellow-accent/70 has-checked:bg-stride-yellow-accent/10 transition-colors'
                            >
                              <input
                                type='radio'
                                name={`custom-${field.id}`}
                                value={option}
                                checked={customResponses[field.id] === option}
                                onChange={() => handleChange(option)}
                                className='accent-stride-yellow-accent w-4 h-4 shrink-0'
                                required={field.required}
                              />
                              <span className='text-white/85 text-sm min-w-0 wrap-break-word'>{option}</span>
                            </label>
                          ))}
                        </div>
                      ) : field.type === 'dropdown' ? (
                        <select
                          value={customResponses[field.id] ?? ''}
                          onChange={e => handleChange(e.target.value)}
                          onBlur={handleBlur}
                          className={`${className} cursor-pointer`}
                          required={field.required}
                        >
                          <option value='' className='bg-stride-purple-primary'>
                            Select an option
                          </option>
                          {(field.options ?? []).map(option => (
                            <option key={option} value={option} className='bg-stride-purple-primary'>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'number' ? (
                        <input
                          type='number'
                          inputMode='numeric'
                          value={customResponses[field.id] ?? ''}
                          onChange={e => handleChange(e.target.value)}
                          onBlur={handleBlur}
                          placeholder={field.placeholder ?? ''}
                          className={className}
                          required={field.required}
                        />
                      ) : field.type === 'link' ? (
                        <input
                          type='url'
                          inputMode='url'
                          value={customResponses[field.id] ?? ''}
                          onChange={e => handleChange(e.target.value)}
                          onBlur={handleBlur}
                          placeholder={field.placeholder ?? 'https://...'}
                          className={className}
                          required={field.required}
                        />
                      ) : (
                        <input
                          type='text'
                          value={customResponses[field.id] ?? ''}
                          onChange={e => handleChange(e.target.value)}
                          onBlur={handleBlur}
                          placeholder={field.placeholder ?? ''}
                          className={className}
                          required={field.required}
                        />
                      )}
                      <FieldError msg={err} />
                    </div>
                  )
                })}
              </div>
            )}

            </div>

            {/* ── Step: review, declarations, commit ── */}
            <div hidden={step !== 'confirm'} className='slay-step space-y-4'>

            {/* What they are about to commit to, read back. */}
            <dl className='rounded-xl border border-white/10 bg-white/4 px-4 text-sm divide-y divide-white/8'>
              <div className='flex items-baseline justify-between gap-4 py-3'>
                <dt className='shrink-0 text-white/55'>Name</dt>
                <dd className='min-w-0 text-right text-white line-clamp-1'>{fullName.trim()}</dd>
              </div>
              <div className='flex items-baseline justify-between gap-4 py-3'>
                <dt className='shrink-0 text-white/55'>Contact</dt>
                <dd className='font-mono text-white tabular-nums'>{contactNumber}</dd>
              </div>
              {selectedPackages.length > 0 && (
                <div className='flex items-baseline justify-between gap-4 py-3'>
                  <dt className='shrink-0 text-white/55'>{selectedPackages.length > 1 ? 'Packages' : 'Package'}</dt>
                  <dd className='min-w-0 text-right text-white line-clamp-2'>{selectedPackages.map(pkg => pkg.name).join(', ')}</dd>
                </div>
              )}
              <div className='flex items-baseline justify-between gap-4 py-3'>
                <dt className='shrink-0 text-white/55'>{inviteOnly ? 'To apply' : 'You pay'}</dt>
                <dd className='flex items-baseline gap-2'>
                  {appliedCoupon && totalPaise !== subtotalPaise && (
                    <span className='font-mono text-white/40 line-through'>{priceOf(subtotalPaise)}</span>
                  )}
                  <span className='font-mono text-base font-bold text-white'>{isPaid ? priceOf(totalPaise) : 'Free'}</span>
                </dd>
              </div>
            </dl>

            {/* Terms & conditions — a document to read, then attest to.
                The copy sits in a recessed well (darker than the modal's glass,
                so it reads as inset rather than a card stacked on a card) and
                fades at its bottom edge while there's more below, so "keep
                reading" is shown rather than implied. */}
            {hasTerms && (
              <div className='pt-5 mt-2 border-t border-white/10'>
                <div className='flex items-baseline justify-between gap-3 mb-2'>
                  <h3 className={sectionHeading}>Event terms</h3>
                  {/* Only the prompt, never a "Read" confirmation: once they've
                      scrolled through, a badge saying so was noise. */}
                  {!termsRead && (
                    <span aria-live='polite' className='text-[11px] text-white/40'>
                      Scroll to read
                    </span>
                  )}
                </div>

                <div
                  ref={measureTerms}
                  onScroll={handleTermsScroll}
                  tabIndex={0}
                  role='region'
                  aria-label='Event terms and conditions'
                  className={`max-h-48 overflow-y-auto overscroll-contain rounded-lg border border-white/10 bg-black/20 px-4 py-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stride-yellow-accent/70 ${
                    termsAtEnd ? '' : 'mask-b-from-88% mask-b-to-100%'
                  } ${termsProse}`}
                >
                  <ReactMarkdown components={TERMS_MARKDOWN_COMPONENTS}>{termsAndConditions ?? ''}</ReactMarkdown>
                </div>

                {/* Ticked or not on arrival is the admin's per-event choice;
                    either way the submit button stays off until it is ticked. */}
                <label className='mt-3 flex items-start gap-2.5 cursor-pointer select-none'>
                  <input
                    type='checkbox'
                    data-field='agreedTerms'
                    checked={agreedTerms}
                    onChange={e => setAgreedTerms(e.target.checked)}
                    className={checkboxBase}
                  />
                  <span className='text-white/70 text-xs leading-snug'>
                    I have read and agree to the event terms and conditions above.
                  </span>
                </label>
              </div>
            )}

            {/* Consent declarations — required ones first, then the optional
                marketing opt-in, which never gates the submit button. */}
            <div className='pt-4 mt-2 border-t border-white/8 space-y-3'>
              <label className='flex items-start gap-2.5 cursor-pointer select-none'>
                <input
                  type='checkbox'
                  data-field='agreedPolicies'
                  checked={agreedPolicies}
                  onChange={e => setAgreedPolicies(e.target.checked)}
                  className={checkboxBase}
                />
                <span className='text-white/70 text-xs leading-snug'>
                  I agree to the{' '}
                  <Link href='/privacy-policy' target='_blank' className='text-stride-yellow-accent hover:underline underline-offset-2'>
                    Privacy Policy
                  </Link>
                  {' '}and{' '}
                  <Link href='/terms-of-service' target='_blank' className='text-stride-yellow-accent hover:underline underline-offset-2'>
                    Terms of Service
                  </Link>.
                </span>
              </label>

              {isMinor && (
                <label className='flex items-start gap-2.5 cursor-pointer select-none'>
                  <input
                    type='checkbox'
                    data-field='agreedGuardian'
                    checked={agreedGuardian}
                    onChange={e => setAgreedGuardian(e.target.checked)}
                    className={checkboxBase}
                  />
                  <span className='text-white/70 text-xs leading-snug'>
                    I am under 18 and have the consent of my parent/guardian to attend this event.
                  </span>
                </label>
              )}

              <label className='flex items-start gap-2.5 cursor-pointer select-none'>
                <input
                  type='checkbox'
                  data-field='agreedSafety'
                  checked={agreedSafety}
                  onChange={e => setAgreedSafety(e.target.checked)}
                  className={checkboxBase}
                />
                {/* Medical fitness. "Learn more" points at the waiver clause itself
                    rather than restating it, so the two can't drift apart. */}
                <span className='text-white/70 text-xs leading-snug'>
                  I confirm that I am medically fit to take part in this experience.{' '}
                  <Link href='/terms-of-service#assumption-of-risk' target='_blank' className='text-stride-yellow-accent hover:underline underline-offset-2'>
                    Learn more
                  </Link>
                </span>
              </label>

              <label className='flex items-start gap-2.5 cursor-pointer select-none'>
                <input
                  type='checkbox'
                  data-field='marketingOptIn'
                  checked={marketingOptIn}
                  onChange={e => setMarketingOptIn(e.target.checked)}
                  className={checkboxBase}
                />
                <span className='text-white/70 text-xs leading-snug'>
                  I agree to be contacted by Stride Run Club for marketing communications.
                </span>
              </label>
            </div>

            {/* Last thing before the button, so nobody submits believing they
                have a spot. */}
            {inviteOnly && (
              <p className='text-amber-200/80 text-xs leading-relaxed'>
                Submitting does not guarantee your participation. {organiser} selects the athletes for this run.
              </p>
            )}

            </div>
            </div>

            {/* Footer — always in view, so Back and Continue never scroll away. */}
            <div className='shrink-0 border-t border-white/10 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]'>
              {/* Also announced as a toast by fail(). */}
              {error && (
                <div role='alert' className='mb-3 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2.5 text-red-400 text-xs'>
                  {error}
                </div>
              )}
              <div className='flex gap-3'>
                {activeIndex > 0 && (
                  <button
                    type='button'
                    onClick={() => goToStep(activeIndex - 1)}
                    disabled={loading}
                    className='inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-md border border-white/20 px-4 text-sm font-semibold text-white hover:bg-white/8 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
                  >
                    <ArrowLeft size={15} aria-hidden='true' />
                    Back
                  </button>
                )}
                <button
                  type='submit'
                  disabled={loading || (isLastStep && (hasPhoneError || (hasTerms && !agreedTerms) || !agreedPolicies || !agreedSafety || (isMinor && !agreedGuardian)))}
                  className='min-h-12 flex-1 rounded-md bg-stride-yellow-accent px-4 text-copy-black font-bold text-sm hover:bg-stride-yellow-accent/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2'
                >
                  {loading ? (
                    <><Spinner /> Processing…</>
                  ) : !isLastStep ? (
                    'Continue'
                  ) : isPaid ? (
                    <>
                      Pay {formatRupees(totalPaise)} via
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src='https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/razorpay-full-icon.webp'
                        alt='Razorpay'
                        className='h-5 w-auto'
                      />
                    </>
                  ) : inviteOnly ? (
                    'Submit application'
                  ) : (
                    'Confirm registration'
                  )}
                </button>
              </div>
            </div>

            </form>
        </div>
      </div>
    </>,
    document.body
  )
}
