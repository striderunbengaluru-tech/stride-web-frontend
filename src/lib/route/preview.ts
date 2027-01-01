import type { LngLat } from '@/lib/route/geo'

/** The drawing is a square this many units wide. */
export const ROUTE_PREVIEW_SIZE = 100
const PADDING = 10
/** Plenty for a thumbnail; a long road-following route has thousands of points. */
const MAX_POINTS = 120

/**
 * A route's shape as the points of an SVG polyline, fitted into a square with
 * north up. East-west distances shrink with latitude, so they are scaled to
 * keep the shape true.
 */
export function routePreviewPoints(path: LngLat[]): string {
  if (path.length < 2) return ''
  const step = Math.max(1, Math.ceil(path.length / MAX_POINTS))
  const kept = path.filter((_, index) => index % step === 0 || index === path.length - 1)
  const squeeze = Math.cos((kept[0][1] * Math.PI) / 180)
  const flat = kept.map(([lng, lat]) => [lng * squeeze, -lat] as const)
  const xs = flat.map(point => point[0])
  const ys = flat.map(point => point[1])
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const width = Math.max(...xs) - minX
  const height = Math.max(...ys) - minY
  const room = ROUTE_PREVIEW_SIZE - PADDING * 2
  const scale = room / Math.max(width, height, Number.EPSILON)
  // Centred in the square on whichever side is the shorter.
  const offsetX = PADDING + (room - width * scale) / 2
  const offsetY = PADDING + (room - height * scale) / 2
  return flat.map(([x, y]) => `${(offsetX + (x - minX) * scale).toFixed(1)},${(offsetY + (y - minY) * scale).toFixed(1)}`).join(' ')
}
