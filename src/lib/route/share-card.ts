import type { LngLat } from '@/lib/route/geo'

// A share card is painted on a canvas, which takes colour values, not class
// names, so the brand tokens' values are spelled out once here.
const YELLOW = '#E1D03F'
const PURPLE = '#4B2862'
const DEEP_PURPLE = '#2E173D'
const WHITE = '#FFFFFF'
const BLACK = '#010101'
const INK = '#0B0B12'
const SOFT_WHITE = 'rgba(255, 255, 255, 0.72)'
const SOFT_BLACK = 'rgba(1, 1, 1, 0.62)'

export const SHARE_CARD_WIDTH = 1080
export const SHARE_CARD_HEIGHT = 1350
export const SHARE_LOGO_URL = '/assets/images/stride-logo-color-transparent.webp'

const W = SHARE_CARD_WIDTH
const H = SHARE_CARD_HEIGHT
const MARGIN = 80

export const SHARE_TEMPLATES = [
  { key: 'event', label: 'Event poster', note: 'Your numbers on the event poster', clear: false },
  { key: 'sticker', label: 'Sticker', note: 'See-through, to place on your own photo', clear: true },
  { key: 'route', label: 'Route', note: 'See-through, the route drawn large', clear: true },
  { key: 'stats', label: 'Big number', note: 'See-through, the distance up front', clear: true },
  { key: 'neon', label: 'Neon', note: 'Glowing route on black', clear: false },
  { key: 'yellow', label: 'Yellow', note: 'Loud, in club yellow', clear: false },
  { key: 'purple', label: 'Purple', note: 'Club purple, ready to post', clear: false },
] as const

export type ShareTemplate = (typeof SHARE_TEMPLATES)[number]['key']

export type ShareCardData = {
  eventName: string
  path: LngLat[]
  /** Already formatted for reading, e.g. "5.02", "31:40", "6:18". */
  distanceKm: string
  time: string
  pace: string
  /** Null when the route has no coins. */
  coins: string | null
}

export type ShareCardAssets = {
  logo: HTMLImageElement | null
  /** The event's poster, for the one template built on it. */
  poster: HTMLImageElement | null
  fonts: { family: string; mono: string }
}

type Box = { x: number; y: number; w: number; h: number }
type Stat = { label: string; value: string }
type Ink = { strong: string; soft: string }
type LineStyle = { color: string; width: number; start: string; end: string; glow?: string }

const ON_DARK: Ink = { strong: WHITE, soft: SOFT_WHITE }
const ON_YELLOW: Ink = { strong: BLACK, soft: SOFT_BLACK }

function ready(image: HTMLImageElement | null): image is HTMLImageElement {
  return image !== null && image.naturalHeight > 0
}

/** The route as a line fitted into `box`, north up, keeping its true shape. */
function tracePath(ctx: CanvasRenderingContext2D, path: LngLat[], box: Box, style: LineStyle) {
  const midLat = path.reduce((sum, p) => sum + p[1], 0) / path.length
  const squeeze = Math.cos((midLat * Math.PI) / 180)
  const xs = path.map(p => p[0] * squeeze)
  const ys = path.map(p => -p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const scale = Math.min(box.w / Math.max(maxX - minX, 1e-9), box.h / Math.max(maxY - minY, 1e-9))
  const left = box.x + (box.w - (maxX - minX) * scale) / 2
  const top = box.y + (box.h - (maxY - minY) * scale) / 2
  const at = (i: number): [number, number] => [left + (xs[i] - minX) * scale, top + (ys[i] - minY) * scale]

  ctx.save()
  if (style.glow) {
    ctx.shadowColor = style.glow
    ctx.shadowBlur = 46
    ctx.shadowOffsetY = 0
  }
  ctx.beginPath()
  path.forEach((_, i) => {
    const [x, y] = at(i)
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.lineWidth = style.width
  ctx.strokeStyle = style.color
  ctx.stroke()
  // A second pass makes the glow read as light, not as a soft edge.
  if (style.glow) ctx.stroke()
  ctx.restore()

  const radius = style.width * 1.1
  for (const [i, fill] of [[0, style.start], [path.length - 1, style.end]] as const) {
    const [x, y] = at(i)
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = style.width * 0.4
    ctx.strokeStyle = style.start
    ctx.stroke()
  }
}

function text(
  ctx: CanvasRenderingContext2D, value: string, x: number, y: number, font: string, fill: string,
  align: CanvasTextAlign = 'center', maxWidth?: number,
) {
  ctx.font = font
  ctx.fillStyle = fill
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(maxWidth === undefined ? value : clipped(ctx, value, maxWidth), x, y)
}

/** Text that is too wide is cut short with an ellipsis, never squeezed. The font must already be set. */
function clipped(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string {
  if (ctx.measureText(value).width <= maxWidth) return value
  let kept = value
  while (kept.length > 1 && ctx.measureText(`${kept}…`).width > maxWidth) kept = kept.slice(0, -1)
  return `${kept.trimEnd()}…`
}

/** A row of labelled numbers, spread evenly across `box`. `y` is the labels' baseline. */
function statRow(ctx: CanvasRenderingContext2D, stats: Stat[], box: { x: number; w: number; y: number }, ink: Ink, fonts: ShareCardAssets['fonts'], size = 72) {
  const slot = box.w / stats.length
  stats.forEach((stat, i) => {
    const x = box.x + slot * i + slot / 2
    text(ctx, stat.label.toUpperCase(), x, box.y, `700 ${Math.round(size * 0.38)}px ${fonts.family}`, ink.soft, 'center', slot - 24)
    text(ctx, stat.value, x, box.y + size * 1.12, `800 ${size}px ${fonts.mono}`, ink.strong, 'center', slot - 24)
  })
}

/** The logo at `height`, centred on `centreX`, its top at `y`. */
function drawLogo(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, centreX: number, y: number, height: number) {
  if (!ready(logo)) return
  const width = (logo.naturalWidth / logo.naturalHeight) * height
  ctx.drawImage(logo, centreX - width / 2, y, width, height)
}

/** Fills the card with `image`, cropped from its centre like a cover photo. */
function cover(ctx: CanvasRenderingContext2D, image: HTMLImageElement) {
  const scale = Math.max(W / image.naturalWidth, H / image.naturalHeight)
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale
  ctx.drawImage(image, (W - w) / 2, (H - h) / 2, w, h)
}

function fade(ctx: CanvasRenderingContext2D, fromY: number, toY: number, from: string, to: string) {
  const gradient = ctx.createLinearGradient(0, fromY, 0, toY)
  gradient.addColorStop(0, from)
  gradient.addColorStop(1, to)
  ctx.fillStyle = gradient
  ctx.fillRect(0, fromY, W, toY - fromY)
}

/** A soft shadow keeps light text readable when the card sits on a bright photo. */
function liftOffPhoto(ctx: CanvasRenderingContext2D) {
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)'
  ctx.shadowBlur = 20
  ctx.shadowOffsetY = 4
}

type Painter = (ctx: CanvasRenderingContext2D, data: ShareCardData, assets: ShareCardAssets, extras: Stat[]) => void

const YELLOW_LINE: LineStyle = { color: YELLOW, width: 14, start: WHITE, end: YELLOW }

const PAINTERS: Record<ShareTemplate, Painter> = {
  // The poster fills the card; a dark fade at the foot carries the numbers.
  event(ctx, data, { poster, fonts }, extras) {
    if (ready(poster)) cover(ctx, poster)
    else { ctx.fillStyle = DEEP_PURPLE; ctx.fillRect(0, 0, W, H) }
    fade(ctx, 700, H, 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.9)')
    text(ctx, 'I RAN', MARGIN, 1060, `800 34px ${fonts.family}`, YELLOW, 'left')
    text(ctx, data.eventName, MARGIN, 1126, `800 58px ${fonts.family}`, WHITE, 'left', W - MARGIN * 2)
    statRow(ctx, [{ label: 'Km', value: data.distanceKm }, { label: 'Time', value: data.time }, ...extras], { x: MARGIN / 2, w: W - MARGIN, y: 1200 }, ON_DARK, fonts, 64)
  },

  // Three numbers stacked over a small route: the shape runners know from other apps.
  sticker(ctx, data, { logo, fonts }) {
    liftOffPhoto(ctx)
    const centre = W / 2
    const rows: Stat[] = [{ label: 'Distance', value: `${data.distanceKm} km` }, { label: 'Pace', value: `${data.pace} /km` }, { label: 'Time', value: data.time }]
    rows.forEach((row, i) => {
      const y = 190 + i * 210
      text(ctx, row.label, centre, y, `600 40px ${fonts.family}`, SOFT_WHITE)
      text(ctx, row.value, centre, y + 104, `800 100px ${fonts.mono}`, WHITE, 'center', W - MARGIN * 2)
    })
    tracePath(ctx, data.path, { x: 340, y: 800, w: 400, h: 300 }, { ...YELLOW_LINE, width: 10 })
    drawLogo(ctx, logo, centre, 1170, 110)
  },

  route(ctx, data, { logo, fonts }, extras) {
    liftOffPhoto(ctx)
    tracePath(ctx, data.path, { x: 130, y: 110, w: W - 260, h: 760 }, YELLOW_LINE)
    statRow(ctx, [{ label: 'Km', value: data.distanceKm }, { label: 'Time', value: data.time }, ...extras], { x: 0, w: W, y: 1000 }, ON_DARK, fonts, 80)
    drawLogo(ctx, logo, W / 2, 1190, 100)
  },

  stats(ctx, data, { logo, fonts }) {
    liftOffPhoto(ctx)
    const centre = W / 2
    drawLogo(ctx, logo, centre, 250, 130)
    text(ctx, data.distanceKm, centre, 760, `900 340px ${fonts.mono}`, WHITE, 'center', W - MARGIN)
    text(ctx, 'KILOMETRES', centre, 850, `800 46px ${fonts.family}`, YELLOW)
    statRow(ctx, [{ label: 'Time', value: data.time }, { label: 'Pace /km', value: data.pace }], { x: 140, w: W - 280, y: 990 }, ON_DARK, fonts, 84)
  },

  neon(ctx, data, { logo, fonts }, extras) {
    ctx.fillStyle = INK
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)'
    const GRID = 60
    for (let x = GRID; x < W; x += GRID) for (let y = GRID; y < H; y += GRID) ctx.fillRect(x - 2, y - 2, 4, 4)
    tracePath(ctx, data.path, { x: 150, y: 150, w: W - 300, h: 660 }, { ...YELLOW_LINE, glow: YELLOW })
    text(ctx, data.eventName.toUpperCase(), W / 2, 950, `700 34px ${fonts.family}`, SOFT_WHITE, 'center', W - MARGIN * 2)
    statRow(ctx, [{ label: 'Km', value: data.distanceKm }, { label: 'Time', value: data.time }, ...extras], { x: 0, w: W, y: 1030 }, { strong: YELLOW, soft: SOFT_WHITE }, fonts, 80)
    drawLogo(ctx, logo, W / 2, 1210, 84)
  },

  yellow(ctx, data, { fonts }, extras) {
    ctx.fillStyle = YELLOW
    ctx.fillRect(0, 0, W, H)
    text(ctx, 'STRIDE RUN CLUB', MARGIN, 130, `800 34px ${fonts.family}`, BLACK, 'left')
    text(ctx, data.distanceKm, MARGIN - 8, 460, `900 330px ${fonts.mono}`, BLACK, 'left', W - MARGIN * 2)
    text(ctx, 'KILOMETRES', MARGIN, 540, `800 46px ${fonts.family}`, PURPLE, 'left')
    tracePath(ctx, data.path, { x: 400, y: 600, w: W - 400 - MARGIN, h: 440 }, { color: PURPLE, width: 14, start: BLACK, end: PURPLE })
    text(ctx, data.eventName, MARGIN, 1130, `700 40px ${fonts.family}`, SOFT_BLACK, 'left', W - MARGIN * 2)
    statRow(ctx, [{ label: 'Time', value: data.time }, ...extras], { x: MARGIN / 2, w: W - MARGIN, y: 1190 }, ON_YELLOW, fonts, 68)
  },

  purple(ctx, data, { logo, fonts }, extras) {
    const wash = ctx.createLinearGradient(0, 0, W, H)
    wash.addColorStop(0, PURPLE)
    wash.addColorStop(1, DEEP_PURPLE)
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, W, H)
    drawLogo(ctx, logo, W / 2, 80, 120)
    tracePath(ctx, data.path, { x: 160, y: 270, w: W - 320, h: 560 }, YELLOW_LINE)
    text(ctx, data.eventName, W / 2, 950, `700 44px ${fonts.family}`, WHITE, 'center', W - MARGIN * 2)
    statRow(ctx, [{ label: 'Km', value: data.distanceKm }, { label: 'Time', value: data.time }, ...extras], { x: 0, w: W, y: 1050 }, ON_DARK, fonts, 80)
  },
}

/**
 * Paints one share card. The see-through templates leave the background
 * clear, so the saved PNG can sit on top of the runner's own photo.
 */
export function drawShareCard(canvas: HTMLCanvasElement, template: ShareTemplate, data: ShareCardData, assets: ShareCardAssets) {
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  // Pace always, coins when the route has them: the numbers most cards end their row with.
  const extras: Stat[] = [{ label: 'Pace /km', value: data.pace }, ...(data.coins ? [{ label: 'Coins', value: data.coins }] : [])]
  PAINTERS[template](ctx, data, assets, extras)
}
