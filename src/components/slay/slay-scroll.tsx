'use client'

import { useEffect } from 'react'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { gsap, MOTION_OK, ScrollTrigger } from './gsap'

/** GSAP's own defaults, restored when the page unmounts. */
const GSAP_LAG_THRESHOLD_MS = 500
const GSAP_LAG_ADJUSTED_MS = 33

/**
 * How much of the remaining distance the page covers each frame. Lenis ships
 * 0.1, which on a trackpad is hard to tell from native scrolling; lower glides
 * for longer. Wheel and trackpad only — touch keeps its native momentum.
 */
const SCROLL_LERP = 0.06

const PAGE_CONTENT = 'main, footer'

/**
 * Lenis asks this of every element between the scrolled one and <html>, so it
 * must be true for an overlay's root only: a direct child of <body> that holds
 * none of the page. Answering "is this outside <main>?" instead is true for
 * <body> itself, which turns smoothing off for the whole page.
 */
function isOverlay(node: HTMLElement) {
  return node.parentElement === document.body && !node.matches(PAGE_CONTENT) && node.querySelector(PAGE_CONTENT) === null
}

/**
 * Lenis smooth scroll for the Slay pages (/join-slay and Slay-branded event
 * pages), driven by GSAP's ticker so scrubbed ScrollTriggers read the same
 * scroll position Lenis writes. Mounted by those pages only, so no other route
 * pays for it. Reduced-motion visitors keep native scrolling.
 */
export function SlayScroll() {
  useEffect(() => {
    if (!window.matchMedia(MOTION_OK).matches) return

    const lenis = new Lenis({
      anchors: true,
      lerp: SCROLL_LERP,
      // Overlays (the registration modal, the image lightbox) are portaled to
      // <body> and scroll on their own, so Lenis must leave their wheel and
      // touch events alone or the page would scroll behind them instead.
      prevent: isOverlay,
    })
    lenis.on('scroll', ScrollTrigger.update)

    const raf = (time: number) => lenis.raf(time * 1000)
    gsap.ticker.add(raf)
    gsap.ticker.lagSmoothing(0)

    return () => {
      gsap.ticker.remove(raf)
      gsap.ticker.lagSmoothing(GSAP_LAG_THRESHOLD_MS, GSAP_LAG_ADJUSTED_MS)
      lenis.destroy()
    }
  }, [])

  return null
}
