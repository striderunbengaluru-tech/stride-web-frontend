// Utility — builds a 1080x1920 Instagram-Story-ready PNG of an event.
// Used by the confirmation page's Share button (see share-confirmation.tsx).
//
// Two looks, one layout: Stride's purple and serif, or Slay's ink, pink and
// Anton for Slay Run Club events (see STORY_THEMES).
//
// Layout, top to bottom: purple background, Stride wordmark, "I AM ATTENDING"
// eyebrow, event name, date + location, then the event poster filling the full
// width between the side margins. No handle or URL, and no runner tag, which
// stays on the page itself.

import { SLAY_LOGOS } from '@/content/slay-photos'

const CANVAS_W = 1080
const CANVAS_H = 1920
const BRAND_PURPLE = '#4B2862'
const BRAND_PURPLE_DARK = '#2a1240'
const BRAND_YELLOW = '#E1D03F'
const PADDING = 80

// Breathing room between the date/location block and the poster. Deliberately
// large: it's the gap a sharer drops Instagram's own link sticker into, and it
// keeps the poster's size and position unchanged from earlier versions.
const POSTER_LEAD_GAP = 90

const LOGO_TOP = 90
const EYEBROW_BASELINE = 246

// Leaves the poster clear of Instagram's own bottom chrome.
const BOTTOM_MARGIN = 70

export type StoryBrand = 'stride' | 'slay'

type StoryTheme = {
  /** Vertical background gradient: top, middle, bottom. */
  background: [string, string, string]
  /** A soft corner glow over the background, or null for none. */
  glow: string | null
  accent: string
  logo: { url: string; width: number }
  /** CSS variable holding the title face, and what to use if it is missing. */
  titleFontVar: string
  titleFallback: string
  titleWeight: number
  titleSize: number
  titleLineHeight: number
  titleUppercase: boolean
}

// Canvas cannot read Tailwind classes, so the brand colours are repeated here.
// They mirror --color-stride-* and --color-slay-* in globals.css.
const STORY_THEMES: Record<StoryBrand, StoryTheme> = {
  stride: {
    background: [BRAND_PURPLE_DARK, BRAND_PURPLE, BRAND_PURPLE_DARK],
    glow: null,
    accent: BRAND_YELLOW,
    // Same raster used in the navbar/footer.
    logo: { url: '/assets/images/stride-logo-color-transparent.png', width: 240 },
    titleFontVar: '--font-libre-baskerville',
    titleFallback: 'Georgia, "Times New Roman", serif',
    titleWeight: 700,
    titleSize: 60,
    titleLineHeight: 74,
    titleUppercase: false,
  },
  slay: {
    background: ['#0B0A0B', '#0B0A0B', '#0B0A0B'],
    glow: '#E6358F',
    accent: '#E6358F',
    logo: { url: SLAY_LOGOS.wordmarkLime.src, width: 250 },
    titleFontVar: '--font-anton',
    titleFallback: 'Impact, "Arial Narrow Bold", sans-serif',
    titleWeight: 400,
    titleSize: 92,
    titleLineHeight: 96,
    titleUppercase: true,
  },
}

// Fallback stacks if the site fonts haven't loaded; the real families
// (resolved from the page's CSS variables at draw time) match the website.
const FALLBACK_BODY = 'system-ui, -apple-system, "Segoe UI", sans-serif'
const FALLBACK_MONO = 'ui-monospace, "SF Mono", Menlo, monospace'

// Read a CSS custom property (e.g. `--font-figtree`) off the live document so
// the canvas uses the exact same font families as the rendered site. Slay's
// display face is declared on the `.slay-page` wrapper, not on <body>.
function cssFont(varName: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const scope = document.querySelector('.slay-page') ?? document.body
  const v = getComputedStyle(scope).getPropertyValue(varName).trim()
  return v ? `${v}, ${fallback}` : fallback
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

// Word-wrap text into up to `maxLines` lines, ellipsing the last one if it overflows.
function layoutWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ''

  for (let i = 0; i < words.length; i++) {
    const candidate = current ? `${current} ${words[i]}` : words[i]
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current)
      current = words[i]
      if (lines.length === maxLines - 1) {
        // Last line: include the rest, ellipse if it overflows
        let rest = words.slice(i).join(' ')
        while (rest.length > 0 && ctx.measureText(rest + '…').width > maxWidth) {
          rest = rest.slice(0, -1)
        }
        lines.push(rest + (rest === words.slice(i).join(' ') ? '' : '…'))
        return lines
      }
    } else {
      current = candidate
    }
  }
  if (current) lines.push(current)
  return lines
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new window.Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

export async function buildStoryCanvas(opts: {
  eventName: string
  eventDate: string | null     // already formatted, e.g. "Sat, 28 Jun · 7:15 AM"
  eventLocation: string | null
  eventBannerUrl: string | null
  brand?: StoryBrand
}): Promise<Blob | null> {
  const theme = STORY_THEMES[opts.brand ?? 'stride']
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_W
  canvas.height = CANVAS_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // Match the website's typography: Libre Baskerville (titles), Figtree (body),
  // Geist Mono (eyebrow). Wait for the page fonts so canvas doesn't fall back.
  try { await (document as Document & { fonts?: FontFaceSet }).fonts?.ready } catch { /* ignore */ }
  const FONT_TITLE = cssFont(theme.titleFontVar, theme.titleFallback)
  const FONT_BODY = cssFont('--font-figtree', FALLBACK_BODY)
  const FONT_MONO = cssFont('--font-geist-mono', FALLBACK_MONO)

  // ── Background — subtle vertical purple gradient ──
  const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H)
  bgGrad.addColorStop(0, theme.background[0])
  bgGrad.addColorStop(0.5, theme.background[1])
  bgGrad.addColorStop(1, theme.background[2])
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  if (theme.glow) {
    const glow = ctx.createRadialGradient(140, 0, 0, 140, 0, 1100)
    glow.addColorStop(0, `${theme.glow}55`)
    glow.addColorStop(1, `${theme.glow}00`)
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)
  }

  // ── Brand block — Stride wordmark (SVG) top-left ──
  // The header is deliberately tight: every pixel saved up here goes to the
  // poster, which now has to fill the full content width.
  const logo = await loadImage(theme.logo.url)
  let logoBottom = LOGO_TOP
  if (logo) {
    const logoW = theme.logo.width
    const ratio = logo.naturalWidth ? logo.naturalHeight / logo.naturalWidth : 0.33
    ctx.drawImage(logo, PADDING, LOGO_TOP, logoW, logoW * ratio)
    logoBottom = LOGO_TOP + logoW * ratio
  }
  // Stride's wordmark is short enough that the eyebrow keeps its long-standing
  // baseline; a taller mark (Slay's) pushes it down instead of colliding.
  const eyebrowY = Math.max(EYEBROW_BASELINE, logoBottom + 66)

  // ── Eyebrow ── (Geist Mono uppercase to match the brand system)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = theme.accent
  ctx.font = `700 34px ${FONT_MONO}`
  // Geist Mono is already a wide monospace face, so keep tracking minimal —
  // extra letter-spacing here reads as gaps between every character.
  ctx.letterSpacing = '1px'
  // Baselines are spaced so there's clear air between the wordmark, the eyebrow
  // and the title — roughly 50px logo-to-eyebrow and 38px eyebrow-to-title once
  // cap heights and descenders are accounted for.
  ctx.fillText('I AM ATTENDING', PADDING, eyebrowY)
  ctx.letterSpacing = '0px'

  // ── Event name — the brand's title face, wraps to max 2 lines ──
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `${theme.titleWeight} ${theme.titleSize}px ${FONT_TITLE}`
  const title = theme.titleUppercase ? opts.eventName.toUpperCase() : opts.eventName
  const nameLines = layoutWrappedText(ctx, title, CANVAS_W - PADDING * 2, 2)
  let cursorY = eyebrowY + 30 + theme.titleSize
  for (const line of nameLines) {
    ctx.fillText(line, PADDING, cursorY)
    cursorY += theme.titleLineHeight
  }

  // ── Date + location ──
  cursorY += 8
  ctx.font = `500 38px ${FONT_BODY}`
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  if (opts.eventDate) {
    ctx.fillText(`📅  ${opts.eventDate}`, PADDING, cursorY)
    cursorY += 52
  }
  if (opts.eventLocation) {
    // Truncate location if very long
    let loc = opts.eventLocation
    while (ctx.measureText(`📍  ${loc}…`).width > CANVAS_W - PADDING * 2 && loc.length > 0) {
      loc = loc.slice(0, -1)
    }
    const locText = loc === opts.eventLocation ? loc : `${loc}…`
    ctx.fillText(`📍  ${locText}`, PADDING, cursorY)
    cursorY += 52
  }

  cursorY += POSTER_LEAD_GAP

  // ── Event poster ──
  // The frame is sized from the poster's own aspect ratio rather than being a
  // fixed box the poster is fitted into. That means nothing is ever cropped and
  // there are no letterbox bars inside the frame either — the border hugs the
  // artwork. It grows upward from a fixed bottom edge, as large as the space
  // left under the date/location block allows, and stays horizontally centred.
  const poster = opts.eventBannerUrl ? await loadImage(opts.eventBannerUrl) : null

  const MAX_FRAME_W = CANVAS_W - PADDING * 2
  const FRAME_BOTTOM = CANVAS_H - BOTTOM_MARGIN
  const AVAILABLE_H = FRAME_BOTTOM - (cursorY + 34)

  const aspect = poster?.naturalWidth && poster.naturalHeight
    ? poster.naturalWidth / poster.naturalHeight
    : 3 / 4 // admin crops posters to 3:4, so that's the sane fallback

  const FRAME_H = Math.min(AVAILABLE_H, MAX_FRAME_W / aspect)
  const FRAME_W = FRAME_H * aspect
  const FRAME_X = (CANVAS_W - FRAME_W) / 2
  const FRAME_Y = FRAME_BOTTOM - FRAME_H

  // Frame background (visible only if the poster failed to load)
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  drawRoundedRect(ctx, FRAME_X, FRAME_Y, FRAME_W, FRAME_H, 32)
  ctx.fill()

  if (poster) {
    ctx.save()
    drawRoundedRect(ctx, FRAME_X, FRAME_Y, FRAME_W, FRAME_H, 32)
    ctx.clip()
    // Contain-fit. Because the frame was derived from this image's aspect it
    // fills exactly — no crop, no bars.
    const scale = Math.min(FRAME_W / poster.naturalWidth, FRAME_H / poster.naturalHeight)
    const drawW = poster.naturalWidth * scale
    const drawH = poster.naturalHeight * scale
    ctx.drawImage(
      poster,
      FRAME_X + (FRAME_W - drawW) / 2,
      FRAME_Y + (FRAME_H - drawH) / 2,
      drawW,
      drawH,
    )
    ctx.restore()
  }

  // Subtle border around the frame
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.lineWidth = 2
  drawRoundedRect(ctx, FRAME_X, FRAME_Y, FRAME_W, FRAME_H, 32)
  ctx.stroke()

  return new Promise<Blob | null>(resolve => {
    canvas.toBlob(b => resolve(b), 'image/png')
  })
}
