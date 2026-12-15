'use client'

import { useEffect } from 'react'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { gsap, MOTION_OK, ScrollTrigger } from './gsap'

/** GSAP's own defaults, restored when the page unmounts. */
const GSAP_LAG_THRESHOLD_MS = 500
const GSAP_LAG_ADJUSTED_MS = 33

/**
 * Lenis smooth scroll for /partnerships only, driven by GSAP's ticker so the
 * scrubbed ScrollTriggers on this page read the same scroll position Lenis
 * writes. Mounted by the page, so no other route pays for it. Reduced-motion
 * visitors keep native scrolling.
 */
export default function PartnershipsScroll() {
  useEffect(() => {
    if (!window.matchMedia(MOTION_OK).matches) return

    const lenis = new Lenis({ anchors: true })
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
