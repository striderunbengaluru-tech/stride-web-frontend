/** The picture beside the instruction. `back` is an arrow turned to point the way back to the route. */
export type FloatIcon =
  | 'straight' | 'slight-left' | 'left' | 'sharp-left' | 'slight-right' | 'right' | 'sharp-right' | 'u-turn'
  | 'flag' | 'lap' | 'locate' | 'back'

export type FloatStat = { label: string; value: string }

/** What the floating widget shows: the next instruction and how the run stands. */
export type FloatCard = {
  icon: FloatIcon
  /** For `back`: degrees clockwise from straight up. */
  angle: number
  /** The distance to the next instruction, e.g. "230". */
  value: string
  unit: string
  /** The instruction itself, e.g. "Turn left". */
  line: string
  /** Share of the run covered, 0 to 1; null before the run begins. */
  progress: number | null
  /** Up to five figures along the bottom. */
  stats: FloatStat[]
  /** Off the route: drawn in red. */
  alert: boolean
  /** The run is over: drawn in black, so it is plainly a different card. */
  done?: boolean
}

export const FLOAT_CARD_WIDTH = 480
export const FLOAT_CARD_HEIGHT = 270

// A canvas cannot read the site's colour tokens, so the brand colours are repeated here.
const YELLOW = '#E1D03F'
const BLACK = '#010101'
const RED = '#DC2626'
const WHITE = '#FFFFFF'
const MARGIN = 24
const FONT = 'system-ui, -apple-system, sans-serif'
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace'
const ICON_BOX = 104
const ICON_STROKE = 11
const MAX_STATS = 5
const FLAG_SQUARES = 3
const SMALL_LINE_PX = 22
/** Small enough that five figures sit apart with room between them. */
const STAT_VALUE_PX = 26

type Ctx = CanvasRenderingContext2D

/** Cut to fit with an ellipsis. The font must already be set. */
function clipped(ctx: Ctx, value: string, maxWidth: number): string {
  if (ctx.measureText(value).width <= maxWidth) return value
  let kept = value
  while (kept.length > 1 && ctx.measureText(`${kept}…`).width > maxWidth) kept = kept.slice(0, -1)
  return `${kept.trimEnd()}…`
}

/** An arrowhead whose tip is at (x, y), pointing along `heading` (radians, 0 is up). */
function arrowHead(ctx: Ctx, x: number, y: number, heading: number, size = 22) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(heading)
  ctx.beginPath()
  ctx.moveTo(-size, size)
  ctx.lineTo(0, 0)
  ctx.lineTo(size, size)
  ctx.stroke()
  ctx.restore()
}

/** A straight arrow through the middle of the box, turned by `degrees`. */
function straightArrow(ctx: Ctx, degrees: number) {
  ctx.save()
  ctx.rotate((degrees * Math.PI) / 180)
  ctx.beginPath()
  ctx.moveTo(0, 30)
  ctx.lineTo(0, -30)
  ctx.stroke()
  arrowHead(ctx, 0, -30, 0)
  ctx.restore()
}

/** Up, then round a corner to one side. `side` is -1 for left, 1 for right. */
function cornerArrow(ctx: Ctx, side: -1 | 1) {
  ctx.beginPath()
  ctx.moveTo(-18 * side, 32)
  ctx.lineTo(-18 * side, -4)
  ctx.quadraticCurveTo(-18 * side, -16, -6 * side, -16)
  ctx.lineTo(28 * side, -16)
  ctx.stroke()
  arrowHead(ctx, 28 * side, -16, (side * Math.PI) / 2, 18)
}

/** A solid arrowhead with its base at (x, y), pointing along `heading`. Reads cleanly on a curve, where an open one tangles with the line. */
function solidHead(ctx: Ctx, x: number, y: number, heading: number, size = 13) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(heading)
  ctx.beginPath()
  ctx.moveTo(-size, 0)
  ctx.lineTo(size, 0)
  ctx.lineTo(0, -size * 1.5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

/** Up the right side, over the top, and back down the left. */
function uTurnArrow(ctx: Ctx) {
  const half = 18
  ctx.beginPath()
  ctx.moveTo(half, 34)
  ctx.lineTo(half, -10)
  ctx.arc(0, -10, half, 0, Math.PI, true)
  ctx.lineTo(-half, 10)
  ctx.stroke()
  ctx.lineWidth = 4
  solidHead(ctx, -half, 12, Math.PI)
}

/** Most of a circle, clockwise, with the head on its leading end. */
function lapArrow(ctx: Ctx) {
  const radius = 24
  const end = Math.PI * 1.25
  ctx.beginPath()
  ctx.arc(0, 0, radius, -Math.PI * 0.35, end)
  ctx.stroke()
  ctx.lineWidth = 4
  solidHead(ctx, Math.cos(end) * radius, Math.sin(end) * radius, end + Math.PI)
}

function locateDot(ctx: Ctx) {
  ctx.beginPath()
  ctx.arc(0, 0, 26, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, 0, 8, 0, Math.PI * 2)
  ctx.fill()
}

function chequeredFlag(ctx: Ctx) {
  const cell = 16
  const left = -22
  const top = -34
  ctx.beginPath()
  ctx.moveTo(left - 6, top - 2)
  ctx.lineTo(left - 6, 36)
  ctx.stroke()
  ctx.lineWidth = 4
  ctx.strokeRect(left, top, cell * FLAG_SQUARES, cell * FLAG_SQUARES)
  for (let row = 0; row < FLAG_SQUARES; row += 1) {
    for (let column = 0; column < FLAG_SQUARES; column += 1) {
      if ((row + column) % 2 === 0) ctx.fillRect(left + column * cell, top + row * cell, cell, cell)
    }
  }
}

/** Draws the icon centred on the origin, in the current stroke and fill colour. */
function drawIcon(ctx: Ctx, icon: FloatIcon, angle: number) {
  ctx.lineWidth = ICON_STROKE
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  switch (icon) {
    case 'straight': return straightArrow(ctx, 0)
    case 'slight-left': return straightArrow(ctx, -45)
    case 'slight-right': return straightArrow(ctx, 45)
    case 'left':
    case 'sharp-left': return cornerArrow(ctx, -1)
    case 'right':
    case 'sharp-right': return cornerArrow(ctx, 1)
    case 'u-turn': return uTurnArrow(ctx)
    case 'flag': return chequeredFlag(ctx)
    case 'lap': return lapArrow(ctx)
    case 'locate': return locateDot(ctx)
    case 'back': return straightArrow(ctx, angle)
  }
}

function roundedRect(ctx: Ctx, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, radius)
  ctx.fill()
}

/** Draws the widget. Big type throughout: it is read at a glance, at thumbnail size. */
export function drawFloatCard(canvas: HTMLCanvasElement, card: FloatCard): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ink = card.done ? YELLOW : card.alert ? WHITE : BLACK
  const room = FLOAT_CARD_WIDTH - MARGIN * 2

  ctx.globalAlpha = 1
  ctx.fillStyle = card.done ? BLACK : card.alert ? RED : YELLOW
  ctx.fillRect(0, 0, FLOAT_CARD_WIDTH, FLOAT_CARD_HEIGHT)

  // The icon, on a darker tile.
  ctx.fillStyle = ink
  ctx.globalAlpha = card.done ? 0.18 : 0.12
  roundedRect(ctx, MARGIN, MARGIN, ICON_BOX, ICON_BOX, 20)
  ctx.globalAlpha = 1
  ctx.strokeStyle = ink
  ctx.save()
  ctx.translate(MARGIN + ICON_BOX / 2, MARGIN + ICON_BOX / 2)
  drawIcon(ctx, card.icon, card.angle)
  ctx.restore()

  // Distance to the instruction, and the instruction.
  const textX = MARGIN + ICON_BOX + 20
  const textRoom = FLOAT_CARD_WIDTH - MARGIN - textX
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `800 78px ${MONO}`
  ctx.fillText(card.value, textX, 88)
  const valueWidth = ctx.measureText(card.value).width
  ctx.font = `700 34px ${FONT}`
  ctx.fillText(card.unit, textX + valueWidth + 8, 88)
  // A long instruction is set smaller before it is cut short.
  ctx.font = `700 30px ${FONT}`
  if (ctx.measureText(card.line).width > textRoom) ctx.font = `700 ${SMALL_LINE_PX}px ${FONT}`
  ctx.fillText(clipped(ctx, card.line, textRoom), textX, 126)

  // How much of the run is done.
  const barY = 152
  if (card.progress !== null) {
    ctx.globalAlpha = 0.2
    roundedRect(ctx, MARGIN, barY, room, 12, 6)
    ctx.globalAlpha = 1
    roundedRect(ctx, MARGIN, barY, Math.max(12, room * Math.min(1, Math.max(0, card.progress))), 12, 6)
  }

  // The figures along the bottom.
  const stats = card.stats.slice(0, MAX_STATS)
  const slot = room / Math.max(stats.length, 1)
  ctx.textAlign = 'center'
  stats.forEach((stat, index) => {
    const x = MARGIN + slot * index + slot / 2
    ctx.globalAlpha = 1
    ctx.font = `700 ${STAT_VALUE_PX}px ${MONO}`
    ctx.fillText(clipped(ctx, stat.value, slot - 12), x, 212)
    ctx.globalAlpha = 0.7
    ctx.font = `600 16px ${FONT}`
    ctx.fillText(stat.label.toUpperCase(), x, 238)
  })
  ctx.globalAlpha = 1
}
