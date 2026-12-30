import type { Metadata } from 'next'
import SelectScroll from '@/components/stride-select/select-scroll'
import GoldDust from '@/components/stride-select/gold-dust'
import SelectHero from '@/components/stride-select/select-hero'
import SelectManifesto from '@/components/stride-select/select-manifesto'
import { withSelectScript } from '@/components/stride-select/select-script'
import { corinthia } from './fonts'
import SelectPrivileges from '@/components/stride-select/select-privileges'
import SelectGallery from '@/components/stride-select/select-gallery'
import SelectTerms from '@/components/stride-select/select-terms'
import SelectWaitlistForm from '@/components/stride-select/select-waitlist-form'
import { JsonLd } from '@/components/seo/json-ld'
import { graph, organizationId, websiteId, breadcrumbNode } from '@/lib/json-ld'
import { SELECT_INTRO, SELECT_MOMENTS, SELECT_PRIVILEGES, SELECT_TERMS } from './select-data'

const SITE_ORIGIN = 'https://www.strideclub.in'
const CANONICAL_URL = `${SITE_ORIGIN}/stride-select/`
const TITLE = 'Stride Select | The Loyalty Programme of Stride Run Club'
// Link previews get a shorter title: the site name is already shown beside it.
const OG_TITLE = 'Stride Select: For the Members Who Keep Showing Up'
// Kept under 160 characters so search results and link previews show all of it.
const DESCRIPTION =
  'The loyalty programme for Stride Run Club regulars: priority access to every event, 5% off, lead and creator opportunities, Select-only socials and a tee.'
// 1200 x 630, rendered by scripts/render-stride-select-logo.sh.
const OG_IMAGE = {
  url: '/assets/images/stride-select/stride-select-og.png',
  width: 1200,
  height: 630,
  alt: 'Stride Select, the loyalty programme of Stride Run Club, in gold on black with gold dust',
  type: 'image/png',
}

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  openGraph: {
    title: OG_TITLE,
    description: DESCRIPTION,
    url: CANONICAL_URL,
    siteName: 'Stride Run Club',
    images: [OG_IMAGE],
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: OG_TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
  alternates: {
    canonical: CANONICAL_URL,
    types: { 'text/markdown': '/stride-select.md' },
  },
}

const schemaOrg = graph([
  {
    '@type': 'WebPage',
    '@id': `${CANONICAL_URL}#webpage`,
    url: CANONICAL_URL,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: 'en-IN',
    isPartOf: { '@id': websiteId(SITE_ORIGIN) },
    about: { '@id': organizationId(SITE_ORIGIN) },
    breadcrumb: { '@id': `${SITE_ORIGIN}/stride-select#breadcrumb` },
  },
  breadcrumbNode(SITE_ORIGIN, [{ name: 'Stride Select', path: '/stride-select' }]),
])

export default function StrideSelectPage() {
  // `overflow-x-clip`, NOT `overflow-x-hidden`: hidden on one axis makes this a
  // scroll container, which breaks the pinned sections and the sticky dust
  // layer (ScrollTrigger and Lenis both scroll the window).
  return (
    <main
      data-stride-select
      className={`relative overflow-x-clip bg-select-black text-white ${corinthia.variable}`}
    >
      <JsonLd data={schemaOrg} />
      <SelectScroll />
      <GoldDust />

      <div className='relative'>
        <SelectHero />
        <SelectManifesto text={SELECT_INTRO} />
        <SelectPrivileges items={SELECT_PRIVILEGES} />
        <SelectGallery moments={SELECT_MOMENTS} />
        <SelectTerms terms={SELECT_TERMS} />

        <section
          id='waitlist'
          aria-labelledby='waitlist-title'
          className='scroll-mt-24 px-6 pt-[14vh] pb-[20vh] md:px-[5vw] md:pt-[20vh] md:pb-[26vh]'
        >
          <div className='mx-auto grid max-w-6xl gap-16 md:grid-cols-2 md:gap-[8vw]'>
            {/* A size container: the heading is sized from this column's width
                (cqw), not the viewport's. The column stops growing at max-w-6xl, so
                viewport units outgrew it on wide screens and clipped the letters. */}
            <div className='@container'>
              <h2
                id='waitlist-title'
                className='font-libre text-[16cqw] leading-[0.98] tracking-[-0.03em]'
              >
                {/* The same embossed foil as the hero title. The emboss filter has to
                    sit on a parent of the foil-filled text. The foil only paints inside
                    its own box, so the padding makes room for the descenders. */}
                <span className='select-emboss block'>
                  <span className='select-foil -mx-[0.08em] -mb-[0.2em] block px-[0.08em] pb-[0.3em]'>
                    Keep showing up.
                  </span>
                </span>
              </h2>
              <p className='mt-8 max-w-md text-lg leading-relaxed text-white/80'>
                {withSelectScript(
                  'Stride Select is for regulars. Tell us who you are and why you want in, and keep running with us in the meantime.',
                )}
              </p>
            </div>
            <SelectWaitlistForm />
          </div>
        </section>
      </div>
    </main>
  )
}
