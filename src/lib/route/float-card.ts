/** What the floating widget shows: the next instruction and how the run stands. */
export type FloatCard = {
  /** The distance to the next instruction, e.g. "230". */
  value: string
  unit: string
  /** The instruction itself, e.g. "Turn left". */
  line: string
  /** Progress so far, e.g. "1.20 km · 8:14". */
  foot: string
  /** Off the route: drawn in red. */
  alert: boolean
}

export const FLOAT_CARD_WIDTH = 480
export const FLOAT_CARD_HEIGHT = 270

// A canvas cannot read the site's colour tokens, so the brand colours are repeated here.
const YELLOW = '#E1D03F'
const BLACK = '#010101'
const RED = '#DC2626'
const WHITE = '#FFFFFF'
const MARGIN = 28
const FONT = 'system-ui, -apple-system, sans-serif'

/** Cut to fit with an ellipsis. The font must already be set. */
function clipped(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string {
  if (ctx.measureText(value).width <= maxWidth) return value
  let kept = value
  while (kept.length > 1 && ctx.measureText(`${kept}…`).width > maxWidth) kept = kept.slice(0, -1)
  return `${kept.trimEnd()}…`
}

/** Draws the widget. Big type throughout: it is read at a glance, at thumbnail size. */
export function drawFloatCard(canvas: HTMLCanvasElement, card: FloatCard): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ink = card.alert ? WHITE : BLACK
  const room = FLOAT_CARD_WIDTH - MARGIN * 2

  ctx.fillStyle = card.alert ? RED : YELLOW
  ctx.fillRect(0, 0, FLOAT_CARD_WIDTH, FLOAT_CARD_HEIGHT)
  ctx.fillStyle = ink
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  ctx.font = `800 104px ${FONT}`
  ctx.fillText(card.value, MARGIN, 118)
  const valueWidth = ctx.measureText(card.value).width
  ctx.font = `700 44px ${FONT}`
  ctx.fillText(card.unit, MARGIN + valueWidth + 12, 118)

  ctx.font = `700 38px ${FONT}`
  ctx.fillText(clipped(ctx, card.line, room), MARGIN, 176)

  ctx.globalAlpha = 0.75
  ctx.font = `600 30px ${FONT}`
  ctx.fillText(clipped(ctx, card.foot, room), MARGIN, 236)
  ctx.globalAlpha = 1
}
