import type { Map as MapLibreMap, MapOptions } from 'maplibre-gl'

/** The map stays flat: a tilted view and raised buildings hide the route and its points. */
export const FLAT_MAP_OPTIONS = { maxPitch: 0, pitchWithRotate: false, touchPitch: false } as const satisfies Partial<MapOptions>

/** Put on the inner node of a map marker: it then grows and shrinks with the map. */
export const MARKER_SCALE_CLASS = '[scale:var(--marker-scale,1)]'

/** Markers are drawn at their designed size at this zoom. */
const FULL_SIZE_ZOOM = 16
const MIN_MARKER_SCALE = 0.45
const MAX_MARKER_SCALE = 1.25

/** Hides the style's raised 3D buildings; their flat outlines stay. Call once the style has loaded. */
export function hideRaisedBuildings(map: MapLibreMap): void {
  for (const layer of map.getStyle().layers) {
    if (layer.type === 'fill-extrusion') map.setLayoutProperty(layer.id, 'visibility', 'none')
  }
}

/**
 * Keeps markers in step with the map: half the size for every two zoom levels
 * out, within limits that keep them visible and tappable.
 */
export function scaleMarkersWithZoom(map: MapLibreMap): void {
  const apply = () => {
    const scale = Math.min(MAX_MARKER_SCALE, Math.max(MIN_MARKER_SCALE, 2 ** ((map.getZoom() - FULL_SIZE_ZOOM) / 2)))
    map.getContainer().style.setProperty('--marker-scale', scale.toFixed(3))
  }
  apply()
  map.on('zoom', apply)
}

/**
 * Wraps a marker's node so it can scale. The map library positions the outer
 * node with a transform of its own, so the scaling has to sit one level in.
 */
export function scalingMarker(inner: HTMLElement): HTMLDivElement {
  const outer = document.createElement('div')
  inner.classList.add(MARKER_SCALE_CLASS)
  outer.append(inner)
  return outer
}
