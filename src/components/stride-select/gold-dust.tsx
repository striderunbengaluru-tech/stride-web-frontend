'use client'

import { useEffect, useRef } from 'react'
import { MOTION_OK } from './gsap'

/** One mote per this many CSS pixels of canvas, capped so big screens stay cheap. */
const AREA_PER_MOTE_PX = 2400
const MAX_MOTES = 560
const MAX_DPR = 2

const MIN_RADIUS_PX = 0.3
const MAX_RADIUS_PX = 1.5
/** Motes this large or larger get a soft halo, like a flake catching the light. */
const GLINT_RADIUS_PX = 1.2
const GLINT_HALO_SCALE = 5

const DRIFT_PX_PER_S = 9
const TWINKLE_MIN_HZ = 0.08
const TWINKLE_MAX_HZ = 0.45
/** How far a full-depth mote slides per pixel scrolled. Near motes move more. */
const SCROLL_PARALLAX = 0.22
const MAX_FRAME_S = 0.05

/** The pointer parts the dust: motes inside this radius are pushed away and catch the light. */
const POINTER_RADIUS_PX = 150
const POINTER_PUSH_PX_PER_S2 = 900
/** Share of a mote's pushed velocity that survives one second, so it settles back into its drift. */
const PUSH_DAMPING_PER_S = 0.08
const POINTER_GLOW = 0.9

const TOKEN_NAMES = ['--color-select-gold-light', '--color-select-gold', '--color-select-gold-deep']

type Mote = {
  x: number
  y: number
  radius: number
  depth: number
  heading: number
  pushX: number
  pushY: number
  /** 0 to 1, how close the pointer is. Brightens the mote. */
  lit: number
  twinkleHz: number
  phase: number
  tone: number
}

const between = (min: number, max: number) => min + Math.random() * (max - min)

function createMote(width: number, height: number): Mote {
  // Squaring the roll keeps most motes tiny, with a few large flakes.
  const depth = Math.random() ** 2
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    radius: MIN_RADIUS_PX + depth * (MAX_RADIUS_PX - MIN_RADIUS_PX),
    depth,
    heading: between(0, Math.PI * 2),
    pushX: 0,
    pushY: 0,
    lit: 0,
    twinkleHz: between(TWINKLE_MIN_HZ, TWINKLE_MAX_HZ),
    phase: between(0, Math.PI * 2),
    tone: Math.floor(Math.random() * TOKEN_NAMES.length),
  }
}

const wrap = (value: number, size: number) => ((value % size) + size) % size

/**
 * The page's material: gold dust hanging in black, each mote twinkling on its
 * own clock, sliding with the scroll by depth and parting around the pointer. Canvas rather than DOM so a
 * few hundred motes cost one layer. Reduced-motion visitors get a single still
 * frame, and the loop stops whenever the tab is hidden.
 */
export default function GoldDust() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    const styles = getComputedStyle(canvas)
    const tones = TOKEN_NAMES.map((name) => styles.getPropertyValue(name).trim())
    const animate = window.matchMedia(MOTION_OK).matches

    let width = 0
    let height = 0
    let motes: Mote[] = []
    let frame = 0
    let lastTime = 0
    let lastScrollY = window.scrollY
    let pointer: { x: number; y: number } | undefined

    const draw = (seconds: number) => {
      context.clearRect(0, 0, width, height)
      for (const mote of motes) {
        const twinkle = 0.5 + 0.5 * Math.sin(mote.phase + seconds * mote.twinkleHz * Math.PI * 2)
        const base = (0.2 + 0.8 * twinkle) * (0.55 + 0.45 * mote.depth)
        const alpha = Math.min(base + mote.lit * POINTER_GLOW, 1)
        context.fillStyle = tones[mote.tone]

        if (mote.radius >= GLINT_RADIUS_PX) {
          context.globalAlpha = alpha * 0.12
          context.beginPath()
          context.arc(mote.x, mote.y, mote.radius * GLINT_HALO_SCALE, 0, Math.PI * 2)
          context.fill()
        }

        context.globalAlpha = alpha
        context.beginPath()
        context.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
    }

    const push = (mote: Mote, delta: number) => {
      mote.lit = 0
      if (!pointer) return

      const dx = mote.x - pointer.x
      const dy = mote.y - pointer.y
      const distance = Math.hypot(dx, dy)
      if (distance >= POINTER_RADIUS_PX || distance === 0) return

      const nearness = 1 - distance / POINTER_RADIUS_PX
      const force = nearness ** 2 * POINTER_PUSH_PX_PER_S2 * (0.4 + mote.depth) * delta
      mote.pushX += (dx / distance) * force
      mote.pushY += (dy / distance) * force
      mote.lit = nearness
    }

    const step = (time: number) => {
      const seconds = time / 1000
      const delta = Math.min(seconds - lastTime, MAX_FRAME_S)
      lastTime = seconds

      const scrolled = window.scrollY - lastScrollY
      lastScrollY = window.scrollY

      const damping = PUSH_DAMPING_PER_S ** delta

      for (const mote of motes) {
        const speed = DRIFT_PX_PER_S * (0.3 + mote.depth) * delta
        mote.heading += between(-0.4, 0.4) * delta
        push(mote, delta)
        mote.pushX *= damping
        mote.pushY *= damping
        mote.x = wrap(mote.x + Math.cos(mote.heading) * speed + mote.pushX * delta, width)
        mote.y = wrap(
          mote.y +
            Math.sin(mote.heading) * speed +
            mote.pushY * delta -
            scrolled * SCROLL_PARALLAX * mote.depth,
          height,
        )
      }

      draw(seconds)
      frame = requestAnimationFrame(step)
    }

    const resize = () => {
      const nextWidth = canvas.clientWidth
      const nextHeight = canvas.clientHeight
      if (nextWidth === width && nextHeight === height) return

      // A new width is a new layout (rotation, a resized window), so the dust is
      // laid out again. A new height alone keeps the motes it has: the frame
      // loop wraps them into the new bounds, so nothing jumps.
      const relayout = nextWidth !== width
      const dpr = Math.min(window.devicePixelRatio, MAX_DPR)
      width = nextWidth
      height = nextHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)

      if (relayout) {
        const count = Math.min(Math.round((width * height) / AREA_PER_MOTE_PX), MAX_MOTES)
        motes = Array.from({ length: count }, () => createMote(width, height))
      }
      // Resizing clears the canvas. Paint straight away rather than wait for the
      // next frame, which a throttled or hidden tab may not deliver for a while.
      draw(lastTime)
    }

    const start = () => {
      if (!animate || frame) return
      lastTime = performance.now() / 1000
      lastScrollY = window.scrollY
      frame = requestAnimationFrame(step)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }
    const onVisibility = () => (document.hidden ? stop() : start())

    // The layer is pointer-events-none so it never blocks the page; the pointer
    // is read from the window instead. The canvas sits at the viewport's origin.
    const onPointerMove = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY }
    }
    const onPointerGone = () => {
      pointer = undefined
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    start()
    document.addEventListener('visibilitychange', onVisibility)
    if (animate) {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      window.addEventListener('pointerup', onPointerGone, { passive: true })
      document.addEventListener('pointerleave', onPointerGone)
    }

    return () => {
      stop()
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerGone)
      document.removeEventListener('pointerleave', onPointerGone)
    }
  }, [])

  return (
    // Fixed to the viewport, so the dust carries on behind the footer as well.
    // The page's own content is positioned and comes later in the DOM, so it
    // paints above this layer. The `select-intro-dust` class fades it in as the
    // second beat of the page reveal.
    //
    // `h-lvh`, not `inset-0`: on a phone the visible viewport grows and shrinks as
    // the address bar hides and shows. A layer tied to it is resized mid-scroll,
    // which clears the canvas and made the dust flicker. The large viewport
    // height never changes while scrolling.
    <div
      aria-hidden='true'
      className='select-intro-dust pointer-events-none fixed inset-x-0 top-0 h-lvh'
    >
      <canvas ref={canvasRef} className='size-full' />
    </div>
  )
}
