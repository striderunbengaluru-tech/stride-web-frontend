'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';

const BG_BASE =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets';

type HeroSlide = {
  file: string;
  // Focal point for object-cover. The hero is full-viewport, so a slide is
  // cropped to a wide band on desktop and a narrow column on phones; slides
  // whose faces sit off-centre pin the crop so no face is cut at either shape.
  // Full literal class strings so Tailwind generates them.
  position: string;
};

// Curated play order: the opener is the crowd shot, then the most impactful.
const BG_SLIDES: readonly HeroSlide[] = [
  { file: 'hero-01.webp', position: 'object-center' },
  { file: 'hero-02.webp', position: 'object-[78%_10%]' },
  { file: 'newsroom-1.webp', position: 'object-center' },
  { file: 'hero-04.webp', position: 'object-[44%_85%]' },
  { file: 'hero-05.webp', position: 'object-center' },
  { file: 'hero-06.webp', position: 'object-[56%_30%]' },
  { file: 'hero-07.webp', position: 'object-[48%_50%]' },
  { file: 'hero-08.webp', position: 'object-[87%_50%]' },
  { file: 'hero-09.webp', position: 'object-[55%_20%]' },
  { file: 'hero-10.webp', position: 'object-[74%_36.5%]' },
  { file: 'hero-11.webp', position: 'object-[5%_39%]' },
  { file: 'hero-12.webp', position: 'object-center' },
  { file: 'hero-13.webp', position: 'object-[44%_40%]' },
  { file: 'hero-14.webp', position: 'object-[57.5%_0%]' },
  { file: 'hero-15.webp', position: 'object-[50%_45%]' },
];

const BG_IMAGES = BG_SLIDES.map((slide) => `${BG_BASE}/${slide.file}`);

const CYCLE_MS = 3000;
// Hold the first slide before cycling starts — keeps the opening viewport
// stable while the page loads (better LCP, no continuous repaint during
// startup), then the slideshow kicks in.
const CYCLE_START_DELAY_MS = 2000;
// Only the first two slides load eagerly (between the start delay and the
// first two 3s slots they cover the opening ~8s); the rest are fetched in the
// background at low priority so they never compete with the page's first paint.
const EAGER_COUNT = 2;

// Blur-up placeholder: a 24px-wide copy of hero-01.webp (the first slide)
// inlined as a data URI (~184 bytes, renders instantly with zero network).
// Shown blurred under the slideshow so there's never a bare purple gap while
// a slide loads.
const HERO_LQIP =
  'data:image/webp;base64,UklGRrAAAABXRUJQVlA4IKQAAAAwBACdASoYABAAPtFUo0uoJKMhsAgBABoJZQC7AYx2yL/Q9ADimYn8BcAA/vMPjQX3g/l6uelqlm0WHBJ0R/c8AWNESPy6fuaec1m0iY8G6M13spq1bOT3uib6kNmvgmhvh0ra3c+vrkdtPoHDmTLfY2rrW+LdI7tJ5DpHiwSOcP6Xc1BKRgUOq747H3v7Tjbs1s34kE4TxBwy0AjiVTxipBIAAA==';

export function HeroBgSlideshow() {
  const [index, setIndex] = React.useState(0);
  // Slides fade in only once their bytes have arrived — until then the
  // blurred placeholder (or the previous slide) stays visible underneath.
  const [loadedSrcs, setLoadedSrcs] = React.useState<Set<string>>(() => new Set());

  const markLoaded = React.useCallback((src: string) => {
    setLoadedSrcs((prev) => {
      if (prev.has(src)) return prev;
      const next = new Set(prev);
      next.add(src);
      return next;
    });
  }, []);

  React.useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const startTimer = setTimeout(() => {
      interval = setInterval(
        () => setIndex((i) => (i + 1) % BG_IMAGES.length),
        CYCLE_MS
      );
    }, CYCLE_START_DELAY_MS);
    return () => {
      clearTimeout(startTimer);
      if (interval) clearInterval(interval);
    };
  }, []);

  // Background-preload the remaining slides sequentially, starting only after
  // the page's load event. One at a time so each download gets the full
  // connection — firing all of them in parallel starved slow connections and
  // logged net::ERR_TIMED_OUT console errors. If a slide isn't ready when its
  // turn comes, the crossfade simply holds the previous image (loadedSrcs gate).
  React.useEffect(() => {
    let cancelled = false;
    const queue = BG_IMAGES.slice(EAGER_COUNT);

    function loadNext(i: number) {
      if (cancelled || i >= queue.length) return;
      const img = new window.Image();
      img.setAttribute('fetchpriority', 'low');
      img.onload = () => loadNext(i + 1);
      img.onerror = () => loadNext(i + 1);
      img.src = queue[i];
    }

    const start = () => loadNext(0);
    if (document.readyState === 'complete') {
      start();
    } else {
      window.addEventListener('load', start, { once: true });
    }
    return () => {
      cancelled = true;
      window.removeEventListener('load', start);
    };
  }, []);

  return (
    <>
      {/* Eager preload — first two slides only */}
      {BG_IMAGES.slice(0, EAGER_COUNT).map((src) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt='' className='hidden' aria-hidden='true' fetchPriority='high' />
      ))}

      {/* Blurred placeholder base layer — instantly visible, covered as soon
          as the first real slide fades in over it */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={HERO_LQIP}
        alt=''
        aria-hidden='true'
        className='absolute inset-0 w-full h-full object-cover blur-2xl scale-110'
      />

      {/* Static first slide — always visible, no JS/hydration gate, so it
          paints the moment its bytes arrive (this is the homepage LCP). The
          animated stack below renders the same image on top once hydrated. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={BG_IMAGES[0]}
        alt=''
        aria-hidden='true'
        fetchPriority='high'
        className={clsx('absolute inset-0 w-full h-full object-cover', BG_SLIDES[0].position)}
      />

      <AnimatePresence>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <motion.img
          key={index}
          src={BG_IMAGES[index]}
          alt=''
          aria-hidden='true'
          ref={(img) => {
            // Cached images can complete before onLoad is attached
            if (img?.complete && img.naturalWidth > 0) markLoaded(img.src);
          }}
          onLoad={(e) => markLoaded(e.currentTarget.src)}
          className={clsx('absolute inset-0 w-full h-full object-cover', BG_SLIDES[index].position)}
          initial={{ opacity: 0 }}
          animate={{ opacity: loadedSrcs.has(BG_IMAGES[index]) ? 1 : 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: 'easeInOut' }}
        />
      </AnimatePresence>
    </>
  );
}
