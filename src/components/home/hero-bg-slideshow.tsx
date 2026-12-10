'use client';

import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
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
  // Optional desktop-only zoom (scale plus transform origin) for wide photos
  // whose subject is small once the full width is on screen.
  desktopZoom?: string;
};

// Curated play order: the opener is the crowd shot, then the most impactful.
const BG_SLIDES: readonly HeroSlide[] = [
  { file: 'hero-01.webp', position: 'object-center' },
  { file: 'newsroom-1.webp', position: 'object-center' },
  { file: 'hero-16.webp', position: 'object-[54%_50%]' },
  { file: 'hero-22.webp', position: 'object-[21%_50%]' },
  {
    file: 'hero-30.webp',
    // Wide, short desktop windows crop more of the height, so the crop moves
    // up there to keep the person in the cap below the navbar.
    position: 'object-[46%_100%] [@media(min-aspect-ratio:16/9)]:object-[46%_70%]',
  },
  { file: 'hero-40.webp', position: 'object-center' },
  {
    file: 'hero-29.webp',
    position: 'object-[52%_60%]',
    desktopZoom: 'lg:scale-[1.4] lg:origin-[60%_60%]',
  },
  { file: 'hero-41.webp', position: 'object-[67%_0%]' },
  { file: 'hero-32.webp', position: 'object-[60%_50%]' },
  { file: 'hero-27.webp', position: 'object-[48%_35%]' },
  {
    file: 'hero-42.webp',
    // Cropped from the top so the lead's head and Stride logo sit below the
    // CTA; a small zoom on 16:10-ish desktops adds clear space under it.
    position: 'object-[53%_0%]',
    desktopZoom:
      'lg:origin-[53%_0%] [@media(min-width:1024px)_and_(max-aspect-ratio:16/9)]:scale-[1.08]',
  },
  { file: 'hero-38.webp', position: 'object-[57%_0%]' },
  { file: 'hero-33.webp', position: 'object-center' },
  { file: 'hero-24.webp', position: 'object-[56%_50%]' },
  { file: 'hero-31.webp', position: 'object-[43%_60%]' },
];

const BG_IMAGES = BG_SLIDES.map((slide) => `${BG_BASE}/${slide.file}`);

// Every slide stays on screen for this long. The timer for a slide starts
// only once its photo has loaded, so a slow download never shortens a slide.
const CYCLE_MS = 3000;
const FADE_S = 0.7;
// Slow Ken Burns zoom over each slide's time on screen.
const ZOOM_SCALE = 1.05;
const ZOOM_DURATION_S = CYCLE_MS / 1000 + FADE_S * 2;
// Loading strategy (keeps the slideshow off the critical path):
// - Slides 1 and 2 load eagerly with the page (slide 1 is the LCP image).
// - Every other slide is fetched lazily, only after the page's load event,
//   one at a time at low priority, and only BUFFER_AHEAD slides ahead of the
//   one on screen. A visitor who leaves early never downloads all 15 photos,
//   and the next slides are always already in cache when their turn comes.
const EAGER_COUNT = 2;
const BUFFER_AHEAD = 3;

// Blur-up placeholder: a 24px-wide copy of hero-01.webp (the first slide)
// inlined as a data URI (~184 bytes, renders instantly with zero network).
// Shown blurred under the slideshow so there's never a bare purple gap while
// a slide loads.
const HERO_LQIP =
  'data:image/webp;base64,UklGRrAAAABXRUJQVlA4IKQAAAAwBACdASoYABAAPtFUo0uoJKMhsAgBABoJZQC7AYx2yL/Q9ADimYn8BcAA/vMPjQX3g/l6uelqlm0WHBJ0R/c8AWNESPy6fuaec1m0iY8G6M13spq1bOT3uib6kNmvgmhvh0ra3c+vrkdtPoHDmTLfY2rrW+LdI7tJ5DpHiwSOcP6Xc1BKRgUOq747H3v7Tjbs1s34kE4TxBwy0AjiVTxipBIAAA==';

function addToSet(src: string) {
  return (prev: Set<string>) => {
    if (prev.has(src)) return prev;
    const next = new Set(prev);
    next.add(src);
    return next;
  };
}

export function HeroBgSlideshow() {
  const [index, setIndex] = React.useState(0);
  // Slides fade in only once their bytes have arrived — until then the
  // blurred placeholder (or the previous slide) stays visible underneath.
  const [loadedSrcs, setLoadedSrcs] = React.useState<Set<string>>(() => new Set());
  // Slides whose download failed are left out of the rotation instead of
  // stalling it.
  const [failedSrcs, setFailedSrcs] = React.useState<Set<string>>(() => new Set());
  const [pageLoaded, setPageLoaded] = React.useState(false);
  const [inFlightSrc, setInFlightSrc] = React.useState<string | null>(null);

  const markLoaded = React.useCallback((src: string) => setLoadedSrcs(addToSet(src)), []);
  const markFailed = React.useCallback((src: string) => setFailedSrcs(addToSet(src)), []);

  const reduceMotion = useReducedMotion();
  const nextIndex = React.useMemo(() => {
    for (let step = 1; step < BG_IMAGES.length; step++) {
      const candidate = (index + step) % BG_IMAGES.length;
      if (!failedSrcs.has(BG_IMAGES[candidate])) return candidate;
    }
    return index;
  }, [index, failedSrcs]);
  const currentLoaded = loadedSrcs.has(BG_IMAGES[index]);
  const nextLoaded = loadedSrcs.has(BG_IMAGES[nextIndex]);
  // The index whose full CYCLE_MS has elapsed; advancing waits on this AND on
  // the next photo being loaded, so no slide is skipped or cut short.
  const [elapsedIndex, setElapsedIndex] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (!currentLoaded) return;
    const timer = setTimeout(() => setElapsedIndex(index), CYCLE_MS);
    return () => clearTimeout(timer);
  }, [index, currentLoaded]);

  React.useEffect(() => {
    if (elapsedIndex === index && nextLoaded) setIndex(nextIndex);
  }, [elapsedIndex, index, nextIndex, nextLoaded]);

  React.useEffect(() => {
    if (document.readyState === 'complete') {
      setPageLoaded(true);
      return;
    }
    const onLoad = () => setPageLoaded(true);
    window.addEventListener('load', onLoad, { once: true });
    return () => window.removeEventListener('load', onLoad);
  }, []);

  // Rolling buffer: keep the next BUFFER_AHEAD slides downloaded, nearest
  // first, one request at a time so each gets the full connection.
  React.useEffect(() => {
    if (!pageLoaded || inFlightSrc) return;
    for (let step = 1; step <= BUFFER_AHEAD; step++) {
      const slide = (index + step) % BG_IMAGES.length;
      const src = BG_IMAGES[slide];
      // Eager slides are fetched by their <img> tags below
      if (slide < EAGER_COUNT || loadedSrcs.has(src) || failedSrcs.has(src)) continue;
      const img = new window.Image();
      img.setAttribute('fetchpriority', 'low');
      img.onload = () => {
        markLoaded(src);
        setInFlightSrc(null);
      };
      img.onerror = () => {
        markFailed(src);
        setInFlightSrc(null);
      };
      img.src = src;
      setInFlightSrc(src);
      return;
    }
  }, [pageLoaded, inFlightSrc, index, loadedSrcs, failedSrcs, markLoaded, markFailed]);

  return (
    <>
      {/* Eager preload — first two slides only. Slide 1 is the LCP image (high
          priority); slide 2 loads alongside at low priority so it never
          competes with it. */}
      {BG_IMAGES.slice(0, EAGER_COUNT).map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=''
          className='hidden'
          aria-hidden='true'
          fetchPriority={i === 0 ? 'high' : 'low'}
          ref={(img) => {
            // Cached images can complete before onLoad is attached
            if (img?.complete && img.naturalWidth > 0) markLoaded(src);
          }}
          onLoad={() => markLoaded(src)}
          onError={() => markFailed(src)}
        />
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
        {/* The keyed wrapper fades and carries the slide's desktop zoom; the
            image inside runs the Ken Burns zoom, so the two never fight. */}
        <motion.div
          key={index}
          className={clsx('absolute inset-0', BG_SLIDES[index].desktopZoom)}
          initial={{ opacity: 0 }}
          animate={{ opacity: currentLoaded ? 1 : 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: FADE_S, ease: 'easeInOut' }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <motion.img
            src={BG_IMAGES[index]}
            alt=''
            aria-hidden='true'
            ref={(img) => {
              // Cached images can complete before onLoad is attached
              if (img?.complete && img.naturalWidth > 0) markLoaded(img.src);
            }}
            onLoad={(e) => markLoaded(e.currentTarget.src)}
            className={clsx('absolute inset-0 w-full h-full object-cover', BG_SLIDES[index].position)}
            initial={{ scale: 1 }}
            animate={{ scale: currentLoaded && !reduceMotion ? ZOOM_SCALE : 1 }}
            transition={{ duration: ZOOM_DURATION_S, ease: 'linear' }}
          />
        </motion.div>
      </AnimatePresence>
    </>
  );
}
