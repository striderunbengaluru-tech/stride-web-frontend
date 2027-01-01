// Geometry for a run route: a line of [lng, lat] points, and where a runner is
// along it. Pure functions with no map library and no browser APIs, so the
// route editor, the server action and the navigation screen share one set of
// rules and the maths can be unit tested.

/** GeoJSON order: longitude first. */
export type LngLat = [number, number]

const EARTH_RADIUS_M = 6_371_000
const RAD = Math.PI / 180

export function haversineMeters(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * RAD
  const dLng = (b[0] - a[0]) * RAD
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Compass bearing from `a` to `b`, 0 to 360 with north at 0. */
export function bearingDeg(a: LngLat, b: LngLat): number {
  const dLng = (b[0] - a[0]) * RAD
  const y = Math.sin(dLng) * Math.cos(b[1] * RAD)
  const x =
    Math.cos(a[1] * RAD) * Math.sin(b[1] * RAD) -
    Math.sin(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.cos(dLng)
  return (Math.atan2(y, x) / RAD + 360) % 360
}

/** Distance from the start to each point, so `cum[cum.length - 1]` is the route length. */
export function cumulativeDistances(path: readonly LngLat[]): number[] {
  const cum = [0]
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + haversineMeters(path[i - 1], path[i]))
  return cum
}

export function pathLengthMeters(path: readonly LngLat[]): number {
  const cum = cumulativeDistances(path)
  return cum[cum.length - 1] ?? 0
}

/** The point `along` metres from the start, clamped to the route's ends. */
export function pointAtDistance(path: readonly LngLat[], cum: readonly number[], along: number): LngLat {
  if (path.length === 0) return [0, 0]
  if (along <= 0) return path[0]
  const total = cum[cum.length - 1]
  if (along >= total) return path[path.length - 1]
  let i = 1
  while (i < cum.length - 1 && cum[i] < along) i++
  const span = cum[i] - cum[i - 1]
  const t = span > 0 ? (along - cum[i - 1]) / span : 0
  return [
    path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t,
    path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t,
  ]
}

/** The route from its start up to `along` metres, for drawing the part already run. */
export function pathUpTo(path: readonly LngLat[], cum: readonly number[], along: number): LngLat[] {
  const out: LngLat[] = []
  for (let i = 0; i < path.length && cum[i] <= along; i++) out.push(path[i])
  out.push(pointAtDistance(path, cum, along))
  return out
}

/**
 * Closest point to `p` on the segment a→b. A run route spans a few kilometres,
 * so the ground is treated as flat around `p`: metres east and north of it.
 */
function projectOnSegment(p: LngLat, a: LngLat, b: LngLat): { t: number; meters: number } {
  const mPerLng = 111_320 * Math.cos(p[1] * RAD)
  const mPerLat = 110_540
  const ax = (a[0] - p[0]) * mPerLng
  const ay = (a[1] - p[1]) * mPerLat
  const bx = (b[0] - p[0]) * mPerLng
  const by = (b[1] - p[1]) * mPerLat
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / lengthSq)) : 0
  return { t, meters: Math.hypot(ax + dx * t, ay + dy * t) }
}

export type RoutePosition = {
  /** Metres from the start of the route to the closest point on it. */
  along: number
  /** Metres between the runner and that closest point. */
  offset: number
}

function closestInRange(
  path: readonly LngLat[], cum: readonly number[], p: LngLat, from: number, to: number,
): RoutePosition | null {
  let best: RoutePosition | null = null
  for (let i = 1; i < path.length; i++) {
    if (cum[i] < from || cum[i - 1] > to) continue
    const { t, meters } = projectOnSegment(p, path[i - 1], path[i])
    // Strictly closer only: on a tie the earlier part of the route wins, so a
    // runner standing at the start of a loop is placed at 0 km and not the end.
    if (!best || meters < best.offset) {
      best = { along: cum[i - 1] + (cum[i] - cum[i - 1]) * t, offset: meters }
    }
  }
  return best
}

/** How far behind and ahead of the last known position a runner is looked for first. */
const LOOK_BEHIND_M = 40
const LOOK_AHEAD_M = 250
/** Beyond this the runner is not on the stretch they were last on. */
export const OFF_ROUTE_M = 35
/** A match elsewhere on the route must be this close before progress jumps to it. */
const REJOIN_M = 25

/**
 * Where a runner is along the route.
 *
 * A loop or an out-and-back passes the same spot twice, so the closest point on
 * the whole line is ambiguous. With a previous position (`lastAlong`) the search
 * stays on the stretch just ahead of it, which keeps progress moving forward.
 * Only if the runner is off that stretch AND clearly on another part of the
 * route (they cut a corner, or joined late) does progress jump there.
 */
export function locateOnPath(
  path: readonly LngLat[], cum: readonly number[], p: LngLat, lastAlong: number | null,
): RoutePosition {
  const total = cum[cum.length - 1] ?? 0
  const anywhere = closestInRange(path, cum, p, 0, total) ?? { along: 0, offset: Infinity }
  if (lastAlong === null) return anywhere

  const nearby = closestInRange(path, cum, p, lastAlong - LOOK_BEHIND_M, lastAlong + LOOK_AHEAD_M)
  if (!nearby) return anywhere
  if (nearby.offset > OFF_ROUTE_M && anywhere.offset <= REJOIN_M) return anywhere
  return nearby
}

export const TURN_KINDS = ['slight-left', 'left', 'sharp-left', 'slight-right', 'right', 'sharp-right', 'u-turn'] as const
export type TurnKind = (typeof TURN_KINDS)[number]

export type Turn = {
  /** Metres from the start of the route to the bend. */
  along: number
  kind: TurnKind
}

/** The direction is measured this far either side of a bend, so GPS-sized kinks are ignored. */
const TURN_ARM_M = 15
const SLIGHT_TURN_DEG = 30
const TURN_DEG = 60
const SHARP_TURN_DEG = 120
const U_TURN_DEG = 160
/** Bends closer together than this are one turn to a runner. */
const MERGE_TURNS_M = 25

function turnKind(angle: number): TurnKind | null {
  const size = Math.abs(angle)
  if (size < SLIGHT_TURN_DEG) return null
  if (size >= U_TURN_DEG) return 'u-turn'
  const side = angle < 0 ? 'left' : 'right'
  if (size >= SHARP_TURN_DEG) return `sharp-${side}`
  if (size >= TURN_DEG) return side
  return `slight-${side}`
}

/**
 * The turns along a route, read off its shape: at each point, the direction
 * 15 m before is compared with the direction 15 m after. Working from the line
 * itself means a hand-drawn stretch gets instructions exactly like a stretch
 * snapped to mapped paths.
 */
export function buildTurns(path: readonly LngLat[], cum: readonly number[]): Turn[] {
  const total = cum[cum.length - 1] ?? 0
  const found: (Turn & { size: number })[] = []

  for (let i = 1; i < path.length - 1; i++) {
    const at = cum[i]
    if (at < TURN_ARM_M || at > total - TURN_ARM_M) continue
    const before = bearingDeg(pointAtDistance(path, cum, at - TURN_ARM_M), path[i])
    const after = bearingDeg(path[i], pointAtDistance(path, cum, at + TURN_ARM_M))
    // Signed change of direction: negative is left, positive is right.
    const angle = ((after - before + 540) % 360) - 180
    const kind = turnKind(angle)
    if (!kind) continue

    const previous = found[found.length - 1]
    const size = Math.abs(angle)
    if (previous && at - previous.along < MERGE_TURNS_M) {
      if (size > previous.size) found[found.length - 1] = { along: at, kind, size }
      continue
    }
    found.push({ along: at, kind, size })
  }

  return found.map(({ along, kind }) => ({ along, kind }))
}

const TURN_WORDS: Record<TurnKind, string> = {
  'slight-left': 'Keep left',
  left: 'Turn left',
  'sharp-left': 'Sharp left',
  'slight-right': 'Keep right',
  right: 'Turn right',
  'sharp-right': 'Sharp right',
  'u-turn': 'Turn around',
}

export function turnLabel(kind: TurnKind): string {
  return TURN_WORDS[kind]
}

/** "80 m" under a kilometre (to the nearest 10), "1.2 km" above. */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(0, Math.round(meters / 10) * 10)} m`
  return `${(meters / 1000).toFixed(1)} km`
}

/** Coordinates to about 11 cm: more digits only make the stored route bigger. */
export function roundLngLat(point: LngLat): LngLat {
  return [Math.round(point[0] * 1e6) / 1e6, Math.round(point[1] * 1e6) / 1e6]
}

/** A relaxed social-run pace, used for planning estimates. */
export const EASY_PACE_SECONDS_PER_KM = 420

/** Seconds per kilometre as "6:45". */
export function formatPace(secondsPerKm: number): string {
  const total = Math.round(secondsPerKm)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
