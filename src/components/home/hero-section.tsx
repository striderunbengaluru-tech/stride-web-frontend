import { Suspense } from 'react'
import HeroContent from './hero-content'
import { HeroBgSlideshow } from './hero-bg-slideshow'
import { HeroMemberCta } from './hero-member-cta'
import { findUpcoming } from './up-next-section'
import { getPublishedEvents } from '@/lib/data/events'
import heroData from '@/content/hero.json'

// The only data the hero needs. Its own Suspense boundary keeps the title in
// the page's first paint: if the hero itself awaited this, the whole homepage
// would sit behind the route's loading screen and the title and CTA would
// animate in only once it swapped out.
async function HeroCta() {
  const hasUpcoming = findUpcoming(await getPublishedEvents()).length > 0
  return <HeroMemberCta hasUpcoming={hasUpcoming} />
}

const HeroSection = () => {
  const { title } = heroData

  return (
    <div className='bg-stride-purple-primary'>

      {/* ── Panel 1: Full-viewport title + cycling newsroom images ── */}
      <section className='relative flex flex-col items-center justify-center min-h-dvh overflow-hidden'>
        <HeroBgSlideshow />
        <div className='absolute inset-0 bg-stride-purple-primary/40' />

        {/* No entrance animation on the title or CTA: they render visible in
            the HTML, so they paint once and nothing can replay them. */}
        <h1 className='relative z-10 font-bold text-stride-yellow-accent text-5xl md:text-7xl lg:text-[114px] tracking-tight font-libre text-center px-4'>
          {title}
        </h1>

        {/* Primary CTA — the next event when there is one, otherwise the
            membership pitch for signed-out visitors */}
        <Suspense fallback={null}>
          <HeroCta />
        </Suspense>
      </section>

      {/* ── Panel 2: Content ── */}
      <section className='px-8 py-16 md:px-16 lg:py-24'>
        <HeroContent />
      </section>
    </div>
  )
}

export default HeroSection
