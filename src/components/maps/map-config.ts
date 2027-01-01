import type { LngLat } from '@/lib/route/geo'

// Map tiles come from OpenFreeMap: OpenStreetMap data, no API key and no usage
// cap. The style's own attribution is shown by the map's attribution control
// and must stay visible.
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

/** Where a blank route editor opens: central Bengaluru. */
export const DEFAULT_CENTER: LngLat = [77.5946, 12.9716]
export const DEFAULT_ZOOM = 12

// A map library takes colour values, not class names, so the brand tokens'
// values are spelled out once here. The map is light, so the route is drawn in
// brand purple with a white edge; yellow would vanish against it.
export const ROUTE_COLOR = '#4B2862'
export const ROUTE_EDGE_COLOR = '#FFFFFF'
export const ROUTE_DONE_COLOR = '#A78BBA'
// After dark the runner's map switches to OpenFreeMap's dark style, which is
// easier on the eyes. Purple would vanish on it, so the route turns brand yellow.
export const MAP_STYLE_DARK_URL = 'https://tiles.openfreemap.org/styles/dark'

/** One colour of one layer of a map style: [layer id, paint property, colour]. */
type PaintProperty = 'background-color' | 'fill-color' | 'fill-outline-color' | 'line-color' | 'text-color' | 'text-halo-color'
type PaintOverride = readonly [layer: string, property: PaintProperty, color: string]

// OpenFreeMap's dark style is close to black all over: roads, paths, parks and
// water cannot be told apart at arm's length. These lift it to a slate blue
// night map where each of them reads, while staying easy on the eyes.
const NIGHT_LAND = '#1D2433'
const NIGHT_LABEL_HALO = 'rgba(29, 36, 51, 0.85)'
const NIGHT_PAINT: PaintOverride[] = [
  ['background', 'background-color', NIGHT_LAND],
  ['landuse_residential', 'fill-color', '#212A3B'],
  ['landcover_wood', 'fill-color', '#1F4033'],
  ['landuse_park', 'fill-color', '#1F4033'],
  ['water', 'fill-color', '#173A5E'],
  ['waterway', 'line-color', '#173A5E'],
  ['building', 'fill-color', '#2A3447'],
  ['building', 'fill-outline-color', '#38445A'],
  ['road_area_pier', 'fill-color', NIGHT_LAND],
  ['road_pier', 'line-color', NIGHT_LAND],
  ['highway_path', 'line-color', '#8E9AAF'],
  ['highway_minor', 'line-color', '#4A566C'],
  ['highway_major_casing', 'line-color', '#6E7B94'],
  ['highway_major_inner', 'line-color', '#58657E'],
  ['highway_major_subtle', 'line-color', '#58657E'],
  ['highway_motorway_casing', 'line-color', '#8793AA'],
  ['highway_motorway_inner', 'line-color', '#6A7791'],
  ['highway_motorway_subtle', 'line-color', '#6A7791'],
  ['railway', 'line-color', '#465066'],
  ['railway_minor', 'line-color', '#465066'],
  ['railway_transit', 'line-color', '#465066'],
  ['highway_name_other', 'text-color', '#C3CAD8'],
  ['highway_name_other', 'text-halo-color', NIGHT_LABEL_HALO],
  ['highway_name_motorway', 'text-color', '#D3D9E4'],
  ['water_name', 'text-color', '#8FB4DA'],
  ['water_name', 'text-halo-color', '#173A5E'],
  ...['place_other', 'place_suburb', 'place_village', 'place_town', 'place_city', 'place_city_large'].flatMap((layer): PaintOverride[] => [
    [layer, 'text-color', '#E1E5EC'],
    [layer, 'text-halo-color', NIGHT_LABEL_HALO],
  ]),
]

export type MapTheme = { styleUrl: string; route: string; edge: string; done: string; paint: readonly PaintOverride[] }
export const DAY_THEME: MapTheme = { styleUrl: MAP_STYLE_URL, route: ROUTE_COLOR, edge: ROUTE_EDGE_COLOR, done: ROUTE_DONE_COLOR, paint: [] }
export const NIGHT_THEME: MapTheme = { styleUrl: MAP_STYLE_DARK_URL, route: '#E1D03F', edge: '#1A1023', done: '#8C8436', paint: NIGHT_PAINT }

/** Bengaluru is dark before about 6 am and after about 6:30 pm all year round. */
const DAWN_MINUTES = 6 * 60
const DUSK_MINUTES = 18 * 60 + 30

/** Whether `at`, read on this device's clock, falls in the dark hours. */
export function themeAt(at: Date): MapTheme {
  const minutes = at.getHours() * 60 + at.getMinutes()
  return minutes < DAWN_MINUTES || minutes >= DUSK_MINUTES ? NIGHT_THEME : DAY_THEME
}

/** The dashed line from an off-route runner back to the route. */
export const WAY_BACK_COLOR = '#DC2626'

/** [west, south, east, north] of a line, for fitting the map to it. */
export function boundsOf(path: readonly LngLat[]): [number, number, number, number] {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity
  for (const [lng, lat] of path) {
    west = Math.min(west, lng)
    east = Math.max(east, lng)
    south = Math.min(south, lat)
    north = Math.max(north, lat)
  }
  return [west, south, east, north]
}

export function lineFeature(path: readonly LngLat[]): GeoJSON.Feature<GeoJSON.LineString> {
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.map(p => [p[0], p[1]]) } }
}
