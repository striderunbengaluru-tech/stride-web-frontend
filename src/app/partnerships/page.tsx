import type { Metadata } from 'next'
import PartnershipsScroll from '@/components/partnerships/partnerships-scroll'
import PartnershipsHero from '@/components/partnerships/partnerships-hero'
import { BoldStats } from '@/components/ui/stats-bold'
import LogoWall from '@/components/partnerships/logo-wall'
import WhyStride from '@/components/partnerships/why-stride'
import StatementCta from '@/components/partnerships/statement-cta'
import ReelsStrip, { type Reel } from '@/components/partnerships/reels-strip'
import PartnerGrid from '@/components/partnerships/partner-grid'
import PartnerWithUsButton from '@/components/partnerships/partner-with-us-button'
import { JsonLd } from '@/components/seo/json-ld'
import {
  graph,
  organizationId,
  websiteId,
  breadcrumbNode,
} from '@/lib/json-ld'
import {
  PARTNER_CATEGORIES,
  ALL_PARTNERS,
  WHY_US,
} from './partners-data'

const OG_IMAGE = 'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/partnerships-new-og.png'
const SITE_ORIGIN = 'https://www.strideclub.in'
const CANONICAL_URL = 'https://www.strideclub.in/partnerships/'

export const metadata: Metadata = {
  title: "Partner With India's Fittest Running Community | Stride Run Club",
  description:
    "55,000+ Instagram followers. 10,000+ athletes. 55+ brand partners. Put your brand at every finish line in Bengaluru with India's most engaged running community.",
  openGraph: {
    title: "Partner With India's Fittest Running Community | Stride Run Club",
    description:
      "55,000+ followers. 10,000+ athletes. 55+ brand partners. Authentic partnerships with Bengaluru's most engaged fitness community.",
    url: CANONICAL_URL,
    siteName: 'Stride Run Club',
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: "Partner With Stride Run Club, India's Fittest Running Community",
      },
    ],
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: "Partner With India's Fittest Running Community",
    description:
      "55,000+ followers. 10,000+ athletes. 55+ brands. Authentic partnerships with Bengaluru's most engaged fitness community.",
    images: [OG_IMAGE],
  },
  alternates: {
    canonical: CANONICAL_URL,
    types: { 'text/markdown': '/partnerships.md' },
  },
  other: {
    'og:logo': 'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/logos/stride-logo-color-transparent.png',
  },
}

// The Organization and WebSite nodes come from @/lib/json-ld. This page used to
// declare its own copies at the same `@id`s, and they disagreed with the rest of
// the site: `sameAs` listed only Instagram, and there was no `contactPoint` or
// `address` at all. What stays local is the one thing genuinely specific to this
// page — the partnership programme as a `Service` — attached to the shared
// organisation by `@id` rather than nested inside a second copy of it.
const schemaOrg = graph([
  {
    '@type': 'WebPage',
    '@id': `${CANONICAL_URL}#webpage`,
    url: CANONICAL_URL,
    name: "Partner With India's Fittest Running Community | Stride Run Club",
    description:
      "55,000+ Instagram followers. 10,000+ athletes. 55+ brand partners. Brand partnerships with Bengaluru's most engaged fitness community.",
    image: OG_IMAGE,
    inLanguage: 'en-IN',
    isPartOf: { '@id': websiteId(SITE_ORIGIN) },
    about: { '@id': organizationId(SITE_ORIGIN) },
    breadcrumb: { '@id': `${SITE_ORIGIN}/partnerships#breadcrumb` },
  },
  // Identity nodes come from the root layout; only the Service is page-specific.
  breadcrumbNode(SITE_ORIGIN, [{ name: 'Partnerships', path: '/partnerships' }]),
  {
    '@type': 'Service',
    '@id': `${CANONICAL_URL}#partnership-program`,
    name: 'Brand Partnership Program',
    serviceType: 'Brand partnership and sponsorship',
    description:
      "Authentic brand partnerships with Bengaluru's most engaged running community. Offerings include event title sponsorships, UGC content collaborations, product sampling, WhatsApp community activations, and co-branded race kits.",
    provider: { '@id': organizationId(SITE_ORIGIN) },
    url: CANONICAL_URL,
    areaServed: { '@type': 'City', name: 'Bengaluru' },
    audience: {
      '@type': 'Audience',
      audienceType: 'Urban fitness enthusiasts, aged 22–35, equal gender ratio',
      geographicArea: { '@type': 'City', name: 'Bengaluru' },
    },
    // No price: partnership terms are negotiated per brand, and inventing a
    // number here would be worse than the absence.
    offers: {
      '@type': 'Offer',
      name: 'Brand partnership enquiry',
      availability: 'https://schema.org/InStock',
      url: CANONICAL_URL,
      priceSpecification: {
        '@type': 'PriceSpecification',
        description: 'Quoted per partnership. Contact the team to discuss scope.',
      },
    },
  },
])

const SUPABASE_LOGOS = 'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/logos'

const SUPABASE_WEB_ASSETS = 'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets'

const PARTNERSHIP_REELS: Reel[] = [
  { url: 'https://www.instagram.com/p/DW29ahUkeP9/',  title: 'A stellar partnership with Fuaark',        logoUrl: `${SUPABASE_LOGOS}/fuaark-logo.webp`,     partnerHandle: '@fuaark_official',  thumbnailUrl: `${SUPABASE_WEB_ASSETS}/fuaark-insta-thumb.webp` },
  { url: 'https://www.instagram.com/p/DWmkXvok3p9/', title: "Declared India's fittest club by peakst8", logoUrl: `${SUPABASE_LOGOS}/peakst8-logo.webp`,     partnerHandle: '@peakst8',          thumbnailUrl: `${SUPABASE_WEB_ASSETS}/peakst8-insta-thumb.webp` },
  { url: 'https://www.instagram.com/p/DU2q0Iyj3rn/', title: 'Valentines Day partnership with PUMA and HYROX',  logoUrl: `${SUPABASE_LOGOS}/puma-hyrox-logo.webp`,  partnerHandle: '@pumaindia',        thumbnailUrl: `${SUPABASE_WEB_ASSETS}/puma-hyrox-insta-thumb.webp` },
  { url: 'https://www.instagram.com/p/DMu5SCTPXzG/', title: 'Ran hard, raved harder with Zepto',        logoUrl: `${SUPABASE_LOGOS}/zepto-logo.webp`,       partnerHandle: '@zeptoapp',         thumbnailUrl: `${SUPABASE_WEB_ASSETS}/zepto-insta-thumb.webp` },
  { url: 'https://www.instagram.com/p/DLo1vcfua88/', title: 'With Olympian Neeraj Chopra',              logoUrl: `${SUPABASE_LOGOS}/under-armour-logo.webp`,  partnerHandle: '@underarmourind',   thumbnailUrl: `${SUPABASE_WEB_ASSETS}/neeraj-insta-thumb.webp` },
]

const STATS_PHOTO =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/hero-01.webp'

const SUPPORTING_STATS = [
  { value: '7K+', label: 'WhatsApp community' },
  { value: '10K+', label: 'Athletes impacted' },
  { value: '97+', label: 'Events a year' },
  { value: '55+', label: 'Brand partners' },
]

const SECTION_TITLE =
  'font-libre text-[clamp(2.25rem,5.5vw,4.75rem)] font-bold leading-[1.05] tracking-[-0.02em] text-balance text-white'

export default function PartnershipsPage() {
  // `overflow-x-clip`, NOT `overflow-x-hidden`: hidden on one axis forces the
  // other to `auto`, which makes this a scroll container. That would break the
  // pinned sections below (ScrollTrigger and Lenis both scroll the window) and
  // the fixed captions in <WhyStride>.
  return (
    <main className='min-h-screen overflow-x-clip bg-stride-purple-primary'>
      <JsonLd data={schemaOrg} />
      <PartnershipsScroll />

      <PartnershipsHero />
      <BoldStats
        ariaLabel='Stride in numbers'
        lead={{
          value: '55K+',
          label: 'Instagram followers',
          body: 'A community that inspires each other to show up, get fitter and keep going.',
          image: {
            src: STATS_PHOTO,
            alt: 'A large group of Stride members posing together on the floor at an indoor event',
          },
        }}
        stats={SUPPORTING_STATS}
      />
      <LogoWall partners={ALL_PARTNERS} />
      <WhyStride items={WHY_US} />

      <div className='pt-24 md:pt-36'>
        <StatementCta />
      </div>

      <section aria-labelledby='reels-title' className='mx-auto max-w-7xl py-24 md:px-6 md:py-36'>
        <div className='mb-10 px-6 md:mb-14 md:px-0'>
          <h2 id='reels-title' className={SECTION_TITLE}>
            See it for yourself.
          </h2>
          <p className='mt-5 max-w-xl text-lg leading-relaxed text-white/80'>
            Five recent partnerships, filmed at our own runs.
          </p>
        </div>
        <ReelsStrip reels={PARTNERSHIP_REELS} />
      </section>

      <section aria-labelledby='partners-title' className='mx-auto max-w-7xl px-6 pb-24 md:pb-36'>
        <div className='mb-10 md:mb-14'>
          <h2 id='partners-title' className={SECTION_TITLE}>
            Every industry. One community.
          </h2>
          <p className='mt-5 max-w-xl text-lg leading-relaxed text-white/80'>
            Apparel, food and drink, nutrition, wearables and quick commerce brands have all
            partnered with Stride.
          </p>
        </div>
        <PartnerGrid categories={PARTNER_CATEGORIES} />
      </section>

      <section
        aria-labelledby='final-cta-title'
        className='mx-auto flex max-w-7xl flex-col items-center border-t border-white/20 px-6 pt-16 pb-28 text-center md:pt-24 md:pb-40'
      >
        <h2
          id='final-cta-title'
          className='font-libre text-[clamp(2.5rem,8vw,6rem)] font-bold leading-[1.02] tracking-[-0.02em] text-balance text-white'
        >
          Ready to partner <span className='text-stride-yellow-accent'>with us?</span>
        </h2>
        <p className='mt-6 max-w-md text-lg leading-relaxed text-white/80'>
          Fill in a quick form and we&apos;ll put together a custom partnership package for your
          brand.
        </p>
        <div className='mt-10'>
          <PartnerWithUsButton />
        </div>
      </section>
    </main>
  )
}
