import { Suspense } from 'react'
import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import type { Metadata } from 'next'
import ReactMarkdown from 'react-markdown'
import clsx from 'clsx'
import { CheckCircle2, MapPin, ArrowRight, Hourglass, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { adminClient } from '@/lib/supabase/admin'
import { buildGoogleCalendarUrl, calendarDescription } from '@/lib/google-calendar'
import { PRODUCTION_SITE_URL } from '@/lib/site-url'
import { RunnerTagTicket } from '@/components/events/runner-tag-ticket'
import { WalletPassSection, WalletPassSectionSkeleton } from '@/components/events/wallet-pass-section'
import { ShareConfirmation } from '@/components/events/share-confirmation'
import { Reveal } from '@/components/ui/reveal'
import { PostCard } from '@/components/blog/post-card'
import { BLOG_POSTS } from '@/content/blog/index'
import { formatDateShortIST, formatTimeIST } from '@/lib/utils/ist'
import { priceLabel as priceOf } from '@/lib/utils/money'
import { sumPackageAmountPaise, type SelectedPackage } from '@/types/event'
import { VIEWABLE_REGISTRATION_STATUSES } from '@/lib/events/invite-only'
import { getEventBySlug } from '@/lib/data/events'
import { anton } from '@/app/join-slay/anton'
import '@/app/join-slay/slay.css'
import { SlayScroll } from '@/components/slay/slay-scroll'

// Re-fetch on every visit. Confirmation state is per-user, not cacheable, and
// we want to always reflect the live registration row.
export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ slug: string; regId: string }>
  searchParams: Promise<{ wallet?: string }>
}

// Only the club name varies, and it comes from the event's cached public row —
// nothing about the registration is read here.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const event = await getEventBySlug(slug)
  const description = 'Your event registration is confirmed.'
  return event?.is_slay_event
    ? { title: { absolute: 'Booking Confirmed — Slay Run Club' }, description }
    : { title: 'Booking Confirmed — Stride Run Club', description }
}

// Event times are always IST — see @/lib/utils/event-date.
function formatDateShort(d: string | null) {
  return d ? formatDateShortIST(d) : null
}
function formatTime(d: string | null) {
  return d ? formatTimeIST(d) : null
}


export default async function ConfirmationPage({ params, searchParams }: Props) {
  const { regId } = await params
  const { wallet } = await searchParams

  // One DB round trip instead of the old two-stage waterfall.
  //
  // getClaims() verifies the session JWT locally against the project's public
  // keys (asymmetric signing) — no network hop to Supabase, unlike getUser().
  // Same mechanism src/middleware.ts already relies on. We take only identity
  // (`sub`/`email`) from the token; ownership is still checked against the live
  // registration row below, and no role decision is made on this page, so the
  // "always read role fresh from the DB" rule is untouched.
  const supabase = await createClient()
  const { data: claimsData } = await supabase.auth.getClaims()
  const claims = claimsData?.claims ?? null
  if (!claims) redirect('/become-a-member')

  const userId = claims.sub

  // Having the user id without a network round trip lets the registration and
  // profile reads run as a single parallel stage. The event is embedded via the
  // event_registrations.event_id → events.id foreign key, collapsing what used
  // to be a second stage.
  const [{ data: registration }, { data: profile }] = await Promise.all([
    adminClient
      .from('event_registrations')
      .select(
        'id, user_id, status, amount_paid_paise, razorpay_payment_id, selected_packages, events!inner(name, slug, subtitle, event_date, end_date, location, banner_images, price_paise, distance_km, confirmation_text, invite_only, is_slay_event)'
      )
      .eq('id', regId)
      .single(),
    adminClient
      .from('users')
      .select('full_name, runner_tag')
      .eq('id', userId)
      .single(),
  ])

  // CONFIRMED, plus the two invite-only states: an application awaiting a
  // decision has a receipt worth showing, and a rejected one needs somewhere to
  // land other than a 404. PENDING (checkout in flight) and CANCELLED (payment
  // failed) still 404 — there is nothing to show for either.
  // An approval not yet paid for has no receipt. Its old "View my application"
  // link lands here, so send it to the event page where the Pay button is.
  if (registration?.user_id === userId && registration.status === 'AWAITING_PAYMENT') {
    const linked = Array.isArray(registration.events) ? registration.events[0] : registration.events
    if (linked?.slug) redirect(`/events/${linked.slug}`)
  }

  if (!registration || registration.user_id !== userId
      || !VIEWABLE_REGISTRATION_STATUSES.has(registration.status)) {
    notFound()
  }

  const isApplication = registration.status === 'APPLIED'
  const isRejected = registration.status === 'REJECTED'
  // Gates everything that only means something once a spot is actually held:
  // the wallet passes, the calendar entry, the Stride Tag ticket, the receipt.
  const isConfirmed = registration.status === 'CONFIRMED'

  // PostgREST returns a to-one embed as an object, but normalise defensively so
  // a relationship-shape surprise can't crash the page.
  const event = Array.isArray(registration.events) ? registration.events[0] : registration.events
  if (!event) notFound()

  // Slay Run Club events wear Slay's colours and type here as on the event
  // page: slay.css re-points the brand tokens for anything under `.slay-event`.
  const slay = event.is_slay_event === true
  const codePrefix = slay ? 'SLAY' : 'STRIDE'
  const eyebrowTone = slay ? 'text-copy-white' : 'text-white/50'

  // Invite-only runs use the admin's confirmation text as the note that sits
  // with an application while it awaits a decision. Once the spot is held that
  // note is stale, so a fixed line replaces it. Open events keep showing it.
  const confirmationNote = event.invite_only && !isApplication
    ? null
    : event.confirmation_text?.trim() || null
  const showInviteConfirmedNote = event.invite_only && isConfirmed

  const dateShort = formatDateShort(event.event_date)
  const startTime = formatTime(event.event_date)
  const compactDate = startTime && dateShort ? `${dateShort} · ${startTime}` : dateShort

  let eventBannerUrl: string | null = null
  try {
    const banners = JSON.parse(event.banner_images ?? '[]') as string[]
    eventBannerUrl = banners[0] ?? null
  } catch { /* keep null */ }

  // What this runner actually bought, snapshotted at registration — so an admin
  // editing package prices later can't rewrite their receipt.
  let selectedPackages: SelectedPackage[] = []
  try { selectedPackages = JSON.parse(registration.selected_packages ?? '[]') as SelectedPackage[] }
  catch { selectedPackages = [] }

  // The poster shows what the runner paid when there were packages, since the
  // event's own price_paise is meaningless in that case.
  const priceLabel = selectedPackages.length > 0
    ? priceOf(registration.amount_paid_paise ?? sumPackageAmountPaise(selectedPackages))
    : priceOf(event.price_paise)

  // Add-to-calendar — only for runs that haven't concluded yet. The links inside
  // the calendar entry use the canonical origin, never NEXT_PUBLIC_SITE_URL: the
  // entry sits in the runner's calendar long after this deployment is gone, and
  // adding a run from a local build wrote http://localhost:3000 links into it.
  const concludesAt = event.end_date ?? event.event_date
  const isConcluded = !!concludesAt && new Date(concludesAt).getTime() < Date.now()

  const googleCalendarUrl = event.event_date && !isConcluded
    ? buildGoogleCalendarUrl({
        eventName: event.name,
        startIso: event.event_date,
        endIso: event.end_date ?? null,
        location: event.location ?? null,
        description: calendarDescription({
          siteUrl: PRODUCTION_SITE_URL,
          eventSlug: event.slug,
          registrationId: registration.id,
          runnerTag: profile?.runner_tag ?? null,
          location: event.location ?? null,
        }),
      })
    : null

  // Three most-recent blog posts for the "Keep reading" section
  const blogPicks = [...BLOG_POSTS]
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 3)

  // The ambient glow is a background gradient, not blurred orb elements — see
  // `.ambient-glow` in globals.css. That also lets `overflow-hidden` go from
  // <main>: it was only there to clip the orbs, and as a scroll container it
  // would have killed the view() timeline of every <Reveal> below, silently
  // disabling the scroll reveal on this page.
  return (
    <div className={clsx(slay && `${anton.variable} slay-page slay-event`)}>
    {slay && <SlayScroll />}
    <main className={clsx('relative min-h-screen bg-stride-purple-primary pb-20', !slay && 'ambient-glow')}>

      <div className='relative z-10 pt-28 sm:pt-32'>

        {/* Top sections — narrower for comfortable reading width */}
        <div className='max-w-2xl mx-auto px-5 sm:px-8 space-y-7'>

        {/* ── Header badge — green tick only when a spot is actually held ── */}
        <Reveal>
          <div className='flex flex-col items-center text-center'>
            <div className='relative inline-flex items-center justify-center mb-5'>
              {/* The ping halo is a celebration. An application hasn't been
                  granted anything yet, and a rejection certainly hasn't. */}
              {isConfirmed && (
                <div className={clsx('absolute w-20 h-20 rounded-full animate-ping', slay ? 'bg-slay-lime/12' : 'bg-green-500/12')} style={{ animationDuration: '2.6s' }} aria-hidden='true' />
              )}
              <div className={`relative w-16 h-16 rounded-full flex items-center justify-center border ${
                isConfirmed ? (slay ? 'bg-slay-lime/15 border-slay-lime/50' : 'bg-green-500/20 border-green-500/40')
                : isRejected ? 'bg-white/8 border-white/20'
                : 'bg-stride-yellow-accent/15 border-stride-yellow-accent/40'
              }`}>
                {isConfirmed ? (
                  <CheckCircle2 className={slay ? 'text-slay-lime' : 'text-green-400'} size={28} strokeWidth={2.5} />
                ) : isRejected ? (
                  <XCircle className='text-white/50' size={28} strokeWidth={2.5} />
                ) : (
                  <Hourglass className='text-stride-yellow-accent' size={26} strokeWidth={2.5} />
                )}
              </div>
            </div>
            <h1 className={clsx('text-white', slay ? 'font-slay text-5xl uppercase leading-[0.95] sm:text-6xl' : 'text-3xl sm:text-4xl font-bold leading-tight')}>
              {isConfirmed ? 'Booking confirmed'
                : isRejected ? 'Not selected for this run'
                : 'Application submitted'}
            </h1>
            <p className={clsx(slay ? 'text-copy-white' : 'text-white/45', 'text-sm mt-2')}>
              {isRejected
                ? 'Thank you for applying — we hope to see you at the next one.'
                : <>
                    {isApplication ? 'Application code' : 'Confirmation code'}
                    <span className={clsx('font-mono ml-1', slay ? 'text-copy-white' : 'text-white/70')}>{codePrefix}-{registration.id.slice(0, 8).toUpperCase()}</span>
                  </>}
            </p>
          </div>
        </Reveal>

        {isRejected && (
          <Reveal>
            <div className='rounded-2xl border border-white/15 bg-white/5 px-5 py-4'>
              <p className='text-white/70 text-sm leading-relaxed'>
                We couldn&apos;t proceed with your application this time. Stay tuned for the next experiences.
              </p>
            </div>
          </Reveal>
        )}

        {/* ── A note from Stride — field only, no label, sits right under the header ── */}
        {confirmationNote && (
          <Reveal>
            <div className='rounded-2xl border border-stride-yellow-accent/25 bg-stride-yellow-accent/5 px-5 py-4'>
              <div className='prose prose-invert prose-sm max-w-none prose-p:text-white/85 prose-p:leading-relaxed prose-p:my-1.5 prose-headings:text-white prose-headings:font-bold prose-a:text-stride-yellow-accent prose-strong:text-white prose-li:text-white/85 prose-ul:my-2 prose-ol:my-2 [&_ul>li::marker]:text-stride-yellow-accent [&_ol>li::marker]:text-stride-yellow-accent'>
                <ReactMarkdown>{confirmationNote}</ReactMarkdown>
              </div>
            </div>
          </Reveal>
        )}

        {showInviteConfirmedNote && (
          <Reveal>
            <div className='rounded-2xl border border-stride-yellow-accent/25 bg-stride-yellow-accent/5 px-5 py-4'>
              <p className='text-white/85 text-sm leading-relaxed'>Your spot is now confirmed!</p>
            </div>
          </Reveal>
        )}

        {/* ── Event card — clickable, mirrors the public event card ── */}
        <Reveal>
          <Link
            href={`/events/${event.slug}`}
            className='group block rounded-md border border-white/10 bg-white/4 overflow-hidden hover:border-white/25 hover:bg-white/6 transition-all duration-300'
          >
            {/* Image — 3:4 poster, edge-to-edge */}
            <div className='relative aspect-3/4 bg-white/5'>
              {eventBannerUrl ? (
                <Image
                  src={eventBannerUrl}
                  alt={event.name}
                  fill
                  className='object-cover group-hover:scale-[1.02] transition-transform duration-500'
                  sizes='(max-width: 640px) 100vw, 640px'
                  // This poster is the LCP element. Without `priority` it stays
                  // lazy and only starts downloading after layout, which on
                  // mobile pushed LCP out by seconds.
                  priority
                />
              ) : (
                <div className='absolute inset-0 flex items-center justify-center text-white/10 text-6xl select-none'>
                  🏃
                </div>
              )}
            </div>

            {/* Body */}
            <div className='px-4 py-4'>
              {compactDate && (
                <p className='text-stride-yellow-accent text-sm font-medium mb-1.5 font-mono'>
                  {compactDate}
                </p>
              )}
              <h2 className='text-white font-bold text-xl leading-snug group-hover:text-stride-yellow-accent transition-colors'>
                {event.name}
              </h2>
              {event.subtitle && (
                <p className='text-white/45 text-sm mt-1 line-clamp-1'>{event.subtitle}</p>
              )}

              <div className='flex items-center justify-between mt-2.5 gap-2'>
                {event.location ? (
                  <span className='flex items-center gap-1.5 text-white/55 text-sm min-w-0'>
                    <MapPin size={12} className='shrink-0 text-white/30' />
                    <span className='truncate'>{event.location}</span>
                  </span>
                ) : <span />}
                <span className={`text-sm font-bold shrink-0 ${event.price_paise === 0 ? 'text-green-400' : 'text-white/70'}`}>
                  {priceLabel}
                </span>
              </div>

              <div className='flex items-center gap-1 mt-3 text-white/30 text-xs font-medium group-hover:text-stride-yellow-accent transition-colors'>
                View event details
                <ArrowRight size={12} className='group-hover:translate-x-0.5 transition-transform' />
              </div>
            </div>
          </Link>
        </Reveal>

        {/* ── Receipt — what they picked and what they paid. Every value is read
            straight from the DB (the amount server-verified against Razorpay),
            never from the client. Rendered whenever there's either a payment or a
            package to show: a ₹0 package confirms without a payment, so keying
            this off amount_paid_paise alone would hide the package they chose. ── */}
        {isConfirmed && (registration.amount_paid_paise != null || selectedPackages.length > 0) && (
          <Reveal>
            {/* backdrop-blur is softened on mobile: backdrop-filter forces the
                browser to re-render and re-filter everything behind the element,
                which is one of the costliest things you can do on a low-end
                phone. Desktop keeps the full glass effect. */}
            <div className='rounded-xl bg-white/10 backdrop-blur-sm md:backdrop-blur-md border border-white/15 px-5 py-4'>
              <p className={clsx(eyebrowTone, 'text-[10px] font-bold font-mono uppercase tracking-widest mb-3')}>
                {selectedPackages.length > 0 ? 'Your package' : 'Payment'}
              </p>

              {selectedPackages.map(pkg => (
                <div key={pkg.id} className='flex items-baseline justify-between gap-4 mb-2.5'>
                  <span className='text-white/75 text-sm min-w-0'>{pkg.name}</span>
                  <span className='text-white/75 text-sm shrink-0'>{priceOf(pkg.amountPaise)}</span>
                </div>
              ))}

              <div className={`flex items-center justify-between gap-4 ${selectedPackages.length > 0 ? 'pt-2.5 border-t border-white/8' : ''}`}>
                <span className='text-white/60 text-sm'>
                  {registration.amount_paid_paise != null ? 'Amount paid' : 'Total'}
                </span>
                <span className='text-white font-bold text-sm'>
                  {priceOf(registration.amount_paid_paise ?? sumPackageAmountPaise(selectedPackages))}
                </span>
              </div>

              {registration.razorpay_payment_id && (
                <div className='flex items-center justify-between gap-4 mt-2.5 pt-2.5 border-t border-white/8'>
                  <span className='text-white/60 text-sm shrink-0'>Payment ID</span>
                  <span className='font-mono text-white/70 text-xs truncate'>{registration.razorpay_payment_id}</span>
                </div>
              )}
            </div>
          </Reveal>
        )}

        {/* ── Here's your next steps — wallet, calendar, share.
             The whole block is gated on a held spot: a wallet pass or a
             calendar entry for a run you may not be selected for is worse than
             no affordance at all. It appears the moment an admin approves. ── */}
        {isConfirmed && (
        <>
        <Reveal>
          <h2 className='text-white font-bold text-xl leading-tight pt-2'>Here&apos;s your next steps</h2>
        </Reveal>

        {/* Save to your wallet — streamed separately so the external wallet
            quota check never blocks the rest of the page. Hidden when the run
            is over, the monthly quota is exhausted, or this booking hit its cap.
            The pass QR deep-links to the admin check-in page. */}
        {!isConcluded && (
          <Suspense fallback={<WalletPassSectionSkeleton />}>
            <WalletPassSection
              registrationId={registration.id}
              isConcluded={isConcluded}
              walletFlag={wallet}
            />
          </Suspense>
        )}

        {/* Block your calendar — upcoming runs only */}
        {googleCalendarUrl && (
          <Reveal>
            <div>
              <p className={clsx(eyebrowTone, 'text-[10px] font-bold font-mono uppercase tracking-widest mb-3')}>Block your calendar</p>
              <a
                href={googleCalendarUrl}
                target='_blank'
                rel='noopener noreferrer'
                className='flex items-center justify-center gap-2.5 w-full min-h-11 rounded-md bg-white/10 backdrop-blur-md border border-white/15 hover:border-stride-yellow-accent/50 transition-colors text-white font-semibold text-sm px-5 py-3'
              >
                <Image
                  src='https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/google-calendar-icon.webp'
                  alt=''
                  width={18}
                  height={18}
                  className='shrink-0'
                />
                Add to Google Calendar
              </a>
            </div>
          </Reveal>
        )}

        {/* Spread the word */}
        <Reveal>
          <div>
            <p className={clsx(eyebrowTone, 'text-[10px] font-bold font-mono uppercase tracking-widest mb-3')}>Spread the word</p>
            <ShareConfirmation
              eventName={event.name}
              eventDate={compactDate ?? null}
              eventDateLabel={dateShort ?? null}
              eventTimeLabel={startTime ?? null}
              eventLocation={event.location ?? null}
              eventDistanceKm={event.distance_km ?? null}
              eventSlug={event.slug}
              eventBannerUrl={eventBannerUrl}
              brand={slay ? 'slay' : 'stride'}
            />
          </div>
        </Reveal>

        {/* ── Stride tag ── */}
        <Reveal>
          <RunnerTagTicket
            runnerTag={profile?.runner_tag ?? null}
            registrationId={registration.id}
            userName={profile?.full_name ?? claims.email ?? ''}
          />
        </Reveal>
        </>
        )}

        {/* Applicants and rejected runners get one route forward instead. */}
        {!isConfirmed && (
          <Reveal>
            <Link
              href={`/events/${event.slug}`}
              className='flex items-center justify-center gap-2 w-full min-h-11 rounded-md bg-white/10 backdrop-blur-md border border-white/15 hover:border-stride-yellow-accent/50 transition-colors text-white font-semibold text-sm px-5 py-3'
            >
              Back to the event
              <ArrowRight size={14} aria-hidden='true' />
            </Link>
          </Reveal>
        )}

        </div>
        {/* End narrow column */}

        {/* ── Keep reading — wider column so the 3-up grid breathes on desktop ── */}
        {blogPicks.length > 0 && (
          <div className='max-w-5xl mx-auto px-5 sm:px-8 mt-12 sm:mt-16'>
            <Reveal>
              <div className='pt-8 border-t border-white/8'>
                <div className='flex items-end justify-between gap-4 mb-5'>
                  <div>
                    <p className='text-stride-yellow-accent text-[10px] font-bold font-mono uppercase tracking-widest mb-1.5'>Stride Run Club Blogs</p>
                    <h3 className='text-white font-bold text-xl leading-tight'>Stories and run recaps to read while you lace up.</h3>
                  </div>
                  <Link
                    href='/blog'
                    className='inline-flex items-center gap-1 text-white/40 hover:text-stride-yellow-accent text-sm font-medium transition-colors shrink-0'
                  >
                    All stories
                    <ArrowRight size={13} />
                  </Link>
                </div>
                {/* `reveal-stagger` cascades these cards, which all enter the
                    viewport together. A scroll-timeline animation ignores
                    animation-delay, so the stagger lives in animation-range
                    offsets — see globals.css. */}
                <div className='reveal-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'>
                  {blogPicks.map((post) => (
                    <Reveal key={post.slug}>
                      <PostCard post={post} />
                    </Reveal>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>
        )}

      </div>
    </main>
    </div>
  )
}
