'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { GeolocateControl, Map as MapLibreMap, Marker, NavigationControl, type GeoJSONSource, type MapMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import '@/components/maps/map-worker'
import {
  Coins, CornerUpRight, Eye, Loader2, MapPin, Minus, MousePointerClick, Plus, Redo2, Repeat, Route, Save, Timer, Trash2, Undo2, Waypoints,
  type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { RunNavigator } from '@/components/events/run-navigator'
import { RouteLibrary } from '@/components/admin/route-library'
import { PlaceSearch } from '@/components/maps/place-search'
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard'
import { CHEQUERED, RoutePoints } from '@/components/admin/route-points'
import { deleteEventRouteAction, saveEventRouteAction } from '@/lib/actions/event-route'
import { saveRouteToLibraryAction, updateSavedRouteAction } from '@/lib/actions/route-library'
import {
  buildTurns, cumulativeDistances, EASY_PACE_SECONDS_PER_KM, formatDistance, formatPace, pathLengthMeters, roundLngLat,
  type LngLat,
} from '@/lib/route/geo'
import { coinElement } from '@/components/maps/coin-marker'
import { FLAT_MAP_OPTIONS, hideRaisedBuildings, scaleMarkersWithZoom, scalingMarker } from '@/components/maps/flat-map'
import { MAX_COINS, MAX_LAPS, MAX_WAYPOINTS, ROUTE_NAME_MAX, ROUTE_NAME_MIN, type EventRoute, type RouteWaypoint, type SavedRouteSummary } from '@/types/event-route'
import {
  boundsOf, DEFAULT_CENTER, DEFAULT_ZOOM, lineFeature, MAP_STYLE_URL, ROUTE_COLOR, ROUTE_EDGE_COLOR,
} from '@/components/maps/map-config'

// The public OpenStreetMap routing server (FOSSGIS), walking profile. It is
// sent two coordinates and returns the line between them along mapped paths.
// Only the editor calls it, a few times per route, which is within its fair-use
// terms; nothing about the event or the admin is sent.
const ROUTER_URL = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot'
const ROUTER_TIMEOUT_MS = 8000
const ROUTE_SOURCE = 'route'
/** A tap this close to the start flag, in screen pixels, lands on it and closes the loop. */
const LOOP_SNAP_PX = 24
/** The loop's finish flag sits up and to the right of the start flag it shares a spot with. */
const LOOP_FINISH_OFFSET: [number, number] = [13, -13]
/** Close enough to see the streets around a searched place. */
const SEARCH_ZOOM = 16

/** A clicked point. `snap` says how the stretch leading to it was drawn. */
type Point = { lng: number; lat: number; snap: boolean }
/** The editor's whole state: points, and the line between each pair of neighbours. */
type Draft = { points: Point[]; segments: LngLat[][] }

const EMPTY: Draft = { points: [], segments: [] }

function isLngLatList(value: unknown): value is LngLat[] {
  return Array.isArray(value) && value.length >= 2 && value.every(
    p => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]),
  )
}

/** The line from `a` to `b`: along mapped paths when `snap`, else straight. Throws if the router can't help. */
async function routeBetween(a: Point, b: Point, snap: boolean): Promise<LngLat[]> {
  const straight: LngLat[] = [[a.lng, a.lat], [b.lng, b.lat]]
  if (!snap) return straight

  const response = await fetch(
    `${ROUTER_URL}/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`,
    { signal: AbortSignal.timeout(ROUTER_TIMEOUT_MS) },
  )
  if (!response.ok) throw new Error(`Router answered ${response.status}`)
  const body: unknown = await response.json()
  const coordinates = (body as { routes?: { geometry?: { coordinates?: unknown } }[] })?.routes?.[0]?.geometry?.coordinates
  if (!isLngLatList(coordinates)) throw new Error('Router returned no line')
  // Start and end exactly on the clicked points, so neighbouring stretches meet.
  return [straight[0], ...coordinates.map(p => roundLngLat([p[0], p[1]])), straight[1]]
}

/** One line from the stretches, with each point's index in it. */
function joinDraft(draft: Draft): { path: LngLat[]; waypoints: RouteWaypoint[] } {
  const path: LngLat[] = []
  const waypoints: RouteWaypoint[] = []
  draft.points.forEach((point, i) => {
    if (i === 0) {
      path.push([point.lng, point.lat])
    } else {
      // The stretch's first point is the previous waypoint, already in the path.
      path.push(...draft.segments[i - 1].slice(1))
    }
    waypoints.push({ ...point, at: path.length - 1 })
  })
  return { path, waypoints }
}

function draftFromRoute(route: EventRoute | null): Draft {
  if (!route) return EMPTY
  return {
    points: route.waypoints.map(({ lng, lat, snap }) => ({ lng, lat, snap })),
    segments: route.waypoints.slice(1).map((w, i) => route.path.slice(route.waypoints[i].at, w.at + 1)),
  }
}

type MarkerKind = 'start' | 'finish' | 'via'

// Lucide's flag, as static markup: map markers are plain DOM nodes handed to
// the map library, outside React. Nothing here comes from user input.
const FLAG_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>'

const MARKER_STYLES: Record<MarkerKind, string> = {
  start: 'size-8 rounded-full bg-emerald-500 text-white',
  finish: `size-7 rounded-md ${CHEQUERED}`,
  via: 'size-7 rounded-full bg-stride-purple-primary text-xs font-bold text-white',
}

/** A green flag for the start, a chequered flag for the finish, a number in between. */
function markerElement(kind: MarkerKind, number: number, onClick?: () => void): HTMLDivElement {
  const el = document.createElement('div')
  el.className = `flex cursor-grab items-center justify-center border-2 border-white shadow-md ${MARKER_STYLES[kind]}`
  if (kind === 'start') el.innerHTML = FLAG_ICON
  if (kind === 'via') el.textContent = String(number)
  el.setAttribute('aria-label', kind === 'start' ? 'Start point' : kind === 'finish' ? 'Finish point' : `Point ${number}`)
  el.addEventListener('click', event => {
    // A click on a point is not a click on the map: it must not add another one.
    event.stopPropagation()
    onClick?.()
  })
  return el
}

/** The keys for Undo and Redo, as printed on the keyboard. Shown where there is a keyboard to press. */
const APPLE_SHORTCUTS = { undo: ['⌘', 'Z'], redo: ['⇧', '⌘', 'Z'], undoAria: 'Meta+Z', redoAria: 'Meta+Shift+Z' }
const OTHER_SHORTCUTS = { undo: ['Ctrl', 'Z'], redo: ['Ctrl', '⇧', 'Z'], undoAria: 'Control+Z', redoAria: 'Control+Shift+Z' }

/** A shortcut drawn as keycaps, under the button it belongs to. Hidden on phones, which have no such keys. */
function Shortcut({ keys }: { keys: string[] }) {
  return (
    <span className='hidden items-center justify-center gap-1 md:flex' aria-hidden='true'>
      {keys.map(key => (
        <kbd key={key} className='inline-flex h-6 min-w-6 items-center justify-center rounded border border-white/25 bg-white/10 px-1.5 font-sans text-sm font-semibold leading-none text-white/85'>
          {key}
        </kbd>
      ))}
    </span>
  )
}
const LAP_BUTTON = 'inline-flex size-11 items-center justify-center rounded-md border border-white/15 text-white/80 transition-colors hover:bg-white/6 hover:text-white disabled:cursor-not-allowed disabled:opacity-40'
const BUTTON = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-white/15 px-3.5 text-sm font-medium text-white/80 transition-colors hover:bg-white/6 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 md:min-h-9'

function Metric({ icon: Icon, label, value, unit, note }: {
  icon: LucideIcon; label: string; value: string; unit?: string; note: string
}) {
  return (
    <div className='border-b border-r border-white/10 p-4'>
      <div className='flex items-center gap-2 text-white/55'>
        <span className='flex size-7 shrink-0 items-center justify-center rounded-md bg-stride-yellow-accent/15 text-stride-yellow-accent'>
          <Icon size={15} aria-hidden='true' />
        </span>
        <p className='font-figtree text-xs font-medium'>{label}</p>
      </div>
      <p className='mt-3 font-mono text-3xl font-bold leading-none tracking-tight tabular-nums text-white'>
        {value}
        {unit && <span className='ml-1 text-sm font-medium text-white/50'>{unit}</span>}
      </p>
      <p className='mt-1.5 line-clamp-1 text-xs text-white/45'>{note}</p>
    </div>
  )
}

function StatusChip({ tone, children }: { tone: 'saved' | 'unsaved' | 'idle'; children: string }) {
  return (
    <span className='inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/3 px-2.5 py-1 text-xs font-medium text-white/75'>
      <span
        aria-hidden='true'
        className={clsx('size-1.5 rounded-full', {
          'bg-emerald-400': tone === 'saved',
          'bg-amber-300': tone === 'unsaved',
          'bg-white/30': tone === 'idle',
        })}
      />
      {children}
    </span>
  )
}

/** Where Save puts the route: onto one event, or into the saved routes. */
export type RouteTarget =
  | { kind: 'event'; eventId: string; eventName: string; startsAt: string | null; posterUrl: string | null }
  /** `routeId` is null while the saved route has yet to be created. */
  | { kind: 'library'; routeId: string | null; name: string }

export type RouteBuilderProps = {
  target: RouteTarget
  initialRoute: EventRoute | null
  savedRoutes: SavedRouteSummary[]
  savedRoutesMissing: boolean
  /** Whether this viewer may rename and delete saved routes. */
  canManageSavedRoutes: boolean
}

export function RouteBuilder({
  target, initialRoute, savedRoutes, savedRoutesMissing, canManageSavedRoutes,
}: RouteBuilderProps) {
  const router = useRouter()
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markers = useRef<Marker[]>([])
  const coinMarkers = useRef<Marker[]>([])

  const [draft, setDraft] = useState<Draft>(() => draftFromRoute(initialRoute))
  // Steps taken back with Undo, newest last. Any fresh change to the drawing empties it.
  const [undone, setUndone] = useState<Draft[]>([])
  const commitDraft = useCallback((next: Draft) => {
    setDraft(next)
    setUndone([])
  }, [])
  const [shortcuts] = useState(() => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? APPLE_SHORTCUTS : OTHER_SHORTCUTS))
  // Off to start with: points join with straight lines until the admin asks for roads.
  const [snap, setSnap] = useState(false)
  // What a tap on the map does: extend the route, or drop a coin for runners to collect.
  const [mode, setMode] = useState<'route' | 'coins'>('route')
  const [coins, setCoins] = useState<LngLat[]>(() => initialRoute?.coins ?? [])
  const [lapsWanted, setLapsWanted] = useState(() => initialRoute?.laps ?? 1)
  const [ready, setReady] = useState(false)
  const [routing, setRouting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [hasSaved, setHasSaved] = useState(initialRoute !== null)
  const [name, setName] = useState(target.kind === 'library' ? target.name : '')
  const [saving, startSaving] = useTransition()
  // The runner's screen, opened over the editor with the route as drawn right now.
  const [previewing, setPreviewing] = useState(false)

  useUnsavedChangesGuard(dirty, 'This route has unsaved changes. Leave without saving?')

  const joined = useMemo(() => joinDraft(draft), [draft])
  const distanceM = useMemo(() => pathLengthMeters(joined.path), [joined])
  const turnCount = useMemo(
    () => (joined.path.length >= 2 ? buildTurns(joined.path, cumulativeDistances(joined.path)).length : 0),
    [joined],
  )
  const busy = routing || saving

  // ── Map ────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!container.current) return
    const initialPath = initialRoute?.path
    const map = new MapLibreMap({
      container: container.current,
      style: MAP_STYLE_URL,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      // A double click would both zoom and drop two points.
      doubleClickZoom: false,
      // One finger (or the mouse wheel) scrolls the page past the map; two
      // fingers (or Ctrl + wheel) move the map. A tap still adds a point.
      cooperativeGestures: true,
      attributionControl: { compact: true },
      ...FLAT_MAP_OPTIONS,
      ...(initialPath ? { bounds: boundsOf(initialPath), fitBoundsOptions: { padding: 48 } } : {}),
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    scaleMarkersWithZoom(map)
    map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'top-right')
    map.on('load', () => {
      hideRaisedBuildings(map)
      map.addSource(ROUTE_SOURCE, { type: 'geojson', data: lineFeature([]) })
      map.addLayer({
        id: 'route-edge', type: 'line', source: ROUTE_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ROUTE_EDGE_COLOR, 'line-width': 8 },
      })
      map.addLayer({
        id: 'route-line', type: 'line', source: ROUTE_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ROUTE_COLOR, 'line-width': 5 },
      })
      // A crosshair to pinpoint where a tap lands; a closed hand while the map is being moved.
      const canvas = map.getCanvas()
      canvas.classList.add('cursor-crosshair')
      map.on('dragstart', () => canvas.classList.replace('cursor-crosshair', 'cursor-grabbing'))
      map.on('dragend', () => canvas.classList.replace('cursor-grabbing', 'cursor-crosshair'))
      setReady(true)
    })
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
    // The map is created once; later routes are drawn by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Editing ────────────────────────────────────────────────────────────────
  /** Runs one edit that may need the router, falling back to straight lines if it fails. */
  const edit = useCallback(async (build: (useSnap: boolean) => Promise<Draft>) => {
    setRouting(true)
    setNotice(null)
    try {
      commitDraft(await build(true))
    } catch {
      commitDraft(await build(false))
      setNotice('Couldn’t follow mapped paths for that stretch, so it was drawn as a straight line. Drag the point to try again.')
    } finally {
      setDirty(true)
      setRouting(false)
    }
  }, [commitDraft])

  const addPoint = useCallback((lng: number, lat: number) => {
    if (busy) return
    if (draft.points.length >= MAX_WAYPOINTS) {
      setNotice(`A route can have at most ${MAX_WAYPOINTS} points.`)
      return
    }
    const start = draft.points[0]
    const previous = draft.points[draft.points.length - 1]
    // A tap on or right beside the start flag means "finish here": land exactly on it.
    const map = mapRef.current
    const closes = Boolean(
      map && start && draft.points.length >= 3 && (start.lng !== previous.lng || start.lat !== previous.lat) &&
      map.project([lng, lat]).dist(map.project([start.lng, start.lat])) <= LOOP_SNAP_PX,
    )
    const [x, y] = closes ? [start.lng, start.lat] : roundLngLat([lng, lat])
    if (closes) toast.success('Loop closed. The run finishes where it starts.')
    if (!previous) {
      commitDraft({ points: [{ lng: x, lat: y, snap }], segments: [] })
      setDirty(true)
      return
    }
    void edit(async useSnap => {
      const point: Point = { lng: x, lat: y, snap: snap && useSnap }
      return {
        points: [...draft.points, point],
        segments: [...draft.segments, await routeBetween(previous, point, point.snap)],
      }
    })
  }, [busy, draft, snap, edit, commitDraft])

  const movePoint = useCallback((index: number, lng: number, lat: number) => {
    const [x, y] = roundLngLat([lng, lat])
    void edit(async useSnap => {
      const points = draft.points.map((p, i) => (i === index ? { ...p, lng: x, lat: y } : p))
      const segments = [...draft.segments]
      // The stretch arriving at this point, then the one leaving it.
      for (const i of [index - 1, index]) {
        if (i < 0 || i >= segments.length) continue
        const end = { ...points[i + 1], snap: points[i + 1].snap && useSnap }
        points[i + 1] = end
        segments[i] = await routeBetween(points[i], end, end.snap)
      }
      return { points, segments }
    })
  }, [draft, edit])

  /**
   * Replaces the points with `next`, redrawing only the stretches whose two
   * ends changed. Stretches that survive are reused, so reordering a long
   * route asks the routing server for two or three lines, not all of them.
   */
  const applyPoints = useCallback((next: Point[]) => {
    const stretchKey = (a: Point, b: Point) => `${a.lng},${a.lat}>${b.lng},${b.lat}:${b.snap}`
    const known = new Map(draft.segments.map((segment, i) => [stretchKey(draft.points[i], draft.points[i + 1]), segment]))
    void edit(async useSnap => {
      const points = next.map(point => ({ ...point }))
      const segments: LngLat[][] = []
      for (let i = 1; i < points.length; i++) {
        const kept = known.get(stretchKey(points[i - 1], points[i]))
        if (kept) {
          segments.push(kept)
          continue
        }
        points[i].snap = points[i].snap && useSnap
        segments.push(await routeBetween(points[i - 1], points[i], points[i].snap))
      }
      return { points, segments }
    })
  }, [draft, edit])

  const addCoin = useCallback((lng: number, lat: number) => {
    if (coins.length >= MAX_COINS) {
      setNotice(`A route can have at most ${MAX_COINS} coins.`)
      return
    }
    setCoins([...coins, roundLngLat([lng, lat])])
    setDirty(true)
  }, [coins])

  const changeCoin = useCallback((index: number, to: LngLat | null) => {
    setCoins(coins.flatMap((coin, i) => (i !== index ? [coin] : to ? [roundLngLat(to)] : [])))
    setDirty(true)
  }, [coins])

  const removePoint = (index: number) => applyPoints(draft.points.filter((_, i) => i !== index))

  const shiftPoint = (index: number, by: -1 | 1) => {
    const target = index + by
    if (target < 0 || target >= draft.points.length) return
    const next = [...draft.points]
    ;[next[index], next[target]] = [next[target], next[index]]
    applyPoints(next)
  }

  const canUndo = !busy && draft.points.length > 0
  const canRedo = !busy && undone.length > 0
  const undo = () => {
    if (!canUndo) return
    setUndone([...undone, draft])
    setDraft({ points: draft.points.slice(0, -1), segments: draft.segments.slice(0, -1) })
    setDirty(true)
    setNotice(null)
  }
  const redo = () => {
    if (!canRedo) return
    setDraft(undone[undone.length - 1])
    setUndone(undone.slice(0, -1))
    setDirty(true)
    setNotice(null)
  }

  // Ctrl or Command with Z takes a step back; with Shift as well (or Ctrl + Y) it puts it back.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (previewing || !(event.metaKey || event.ctrlKey)) return
      const target = event.target
      // Typing in a field keeps the browser's own undo.
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      if (key === 'y' || event.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  /** A saved route, put on the map in place of whatever is there. It reaches the event only on Save. */
  const placeSavedRoute = (route: EventRoute, name: string) => {
    commitDraft(draftFromRoute(route))
    setCoins(route.coins)
    setLapsWanted(route.laps)
    setDirty(true)
    setNotice(`"${name}" is on the map. Press Save route to use it for this event.`)
    mapRef.current?.fitBounds(boundsOf(route.path), { padding: 48 })
    container.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const clear = () => {
    commitDraft(EMPTY)
    setCoins([])
    setDirty(true)
    setNotice(null)
  }

  // Map clicks add a point. Re-bound whenever the draft changes so the handler
  // always extends the route as it is now.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const onClick = (event: MapMouseEvent) => (mode === 'coins' ? addCoin : addPoint)(event.lngLat.lng, event.lngLat.lat)
    map.on('click', onClick)
    return () => { map.off('click', onClick) }
  }, [ready, addPoint, addCoin, mode])

  // The coins: drag one to move it, tap one to take it away.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    coinMarkers.current = coins.map((coin, index) => {
      const { element } = coinElement('sm', `Coin ${index + 1}. Tap to remove.`)
      element.classList.add('cursor-pointer')
      element.addEventListener('click', event => {
        event.stopPropagation()
        changeCoin(index, null)
      })
      const marker = new Marker({ element, draggable: true }).setLngLat(coin).addTo(map)
      marker.on('dragend', () => {
        const { lng, lat } = marker.getLngLat()
        changeCoin(index, [lng, lat])
      })
      return marker
    })
    return () => {
      coinMarkers.current.forEach(marker => marker.remove())
      coinMarkers.current = []
    }
  }, [ready, coins, changeCoin])

  // The line.
  useEffect(() => {
    if (!ready) return
    void mapRef.current?.getSource<GeoJSONSource>(ROUTE_SOURCE)?.setData(lineFeature(joined.path))
  }, [ready, joined])

  // The points, each draggable.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const lastIndex = draft.points.length - 1
    const start = draft.points[0]
    const loops = lastIndex >= 2 && start.lng === draft.points[lastIndex].lng && start.lat === draft.points[lastIndex].lat
    markers.current = draft.points.map((point, index) => {
      const kind: MarkerKind = index === 0 ? 'start' : index === lastIndex ? 'finish' : 'via'
      // Tapping the green flag finishes the run on it.
      const onClick = kind === 'start' && lastIndex >= 2 && !loops ? () => addPoint(start.lng, start.lat) : undefined
      const marker = new Marker({
        element: scalingMarker(markerElement(kind, index + 1, onClick)),
        draggable: true,
        ...(kind === 'finish' && loops ? { offset: LOOP_FINISH_OFFSET } : {}),
      })
        .setLngLat([point.lng, point.lat])
        .addTo(map)
      marker.on('dragend', () => {
        const { lng, lat } = marker.getLngLat()
        movePoint(index, lng, lat)
      })
      return marker
    })
    return () => {
      markers.current.forEach(marker => marker.remove())
      markers.current = []
    }
  }, [ready, draft.points, movePoint, addPoint])

  // ── Saving ─────────────────────────────────────────────────────────────────
  const save = () => startSaving(async () => {
    if (target.kind === 'library') {
      const input = { name, waypoints: joined.waypoints, path: joined.path, coins, laps }
      const result = target.routeId
        ? await updateSavedRouteAction(target.routeId, input)
        : await saveRouteToLibraryAction(input)
      if ('error' in result) {
        toast.error(result.error)
        return
      }
      setDirty(false)
      setHasSaved(true)
      toast.success(`Saved "${result.route.name}": ${formatDistance(result.route.distanceM)}`)
      // A new route now has an id: carry on editing it at its own address.
      if (target.routeId) router.refresh()
      else router.replace(`/admin/routes/${result.route.id}`)
      return
    }
    const result = await saveEventRouteAction({ eventId: target.eventId, waypoints: joined.waypoints, path: joined.path, coins, laps })
    if ('error' in result) {
      toast.error(result.error)
      return
    }
    setDirty(false)
    setHasSaved(true)
    toast.success(`Route saved: ${formatDistance(result.distanceM)}`)
    router.refresh()
  })

  const remove = () => {
    if (target.kind !== 'event') return
    if (!window.confirm('Remove this route? Runners will no longer see a navigation map for this event.')) return
    startSaving(async () => {
      const result = await deleteEventRouteAction(target.eventId)
      if ('error' in result) {
        toast.error(result.error)
        return
      }
      commitDraft(EMPTY)
      setDirty(false)
      setHasSaved(false)
      toast.success('Route removed')
      router.refresh()
    })
  }

  const first = draft.points[0]
  const last = draft.points[draft.points.length - 1]
  const hasLine = draft.points.length >= 2
  const isLoop = draft.points.length >= 3 && first.lng === last.lng && first.lat === last.lat
  const canClose = draft.points.length >= 3 && !isLoop
  // Laps only mean something on a loop; opening the loop puts the run back to once round.
  const laps = isLoop ? lapsWanted : 1
  const changeLaps = (to: number) => {
    setLapsWanted(Math.min(MAX_LAPS, Math.max(1, to)))
    setDirty(true)
  }
  const inLibrary = target.kind === 'library'
  const canSave = hasLine && dirty && !busy && (!inLibrary || name.trim().length >= ROUTE_NAME_MIN)

  const [distanceValue, distanceUnit] = (hasLine ? formatDistance(distanceM) : '0 m').split(' ')
  const easyMinutes = Math.round((distanceM / 1000) * EASY_PACE_SECONDS_PER_KM / 60)
  const saveState = dirty
    ? { tone: 'unsaved' as const, label: 'Unsaved changes' }
    : hasSaved
      ? { tone: 'saved' as const, label: 'Saved' }
      : { tone: 'idle' as const, label: 'No route yet' }

  return (
    <div>
      {inLibrary && (
        <div className='mb-4'>
          <label htmlFor='route-name' className='mb-1.5 block text-[11px] font-medium text-white/45'>Route name</label>
          <input
            id='route-name'
            value={name}
            onChange={event => { setName(event.target.value); setDirty(true) }}
            maxLength={ROUTE_NAME_MAX}
            placeholder='e.g. Cubbon Park 5K loop'
            className='min-h-11 w-full rounded-lg border border-white/10 bg-white/3 px-3.5 text-base font-semibold text-white placeholder:font-normal placeholder:text-white/40 focus:border-stride-yellow-accent focus:outline-none sm:max-w-md'
          />
        </div>
      )}

      <div className='mb-3 flex flex-wrap items-center gap-2'>
        <StatusChip tone={saveState.tone}>{saveState.label}</StatusChip>
        {hasLine && <StatusChip tone='idle'>{isLoop ? 'Loop' : 'Point to point'}</StatusChip>}
      </div>

      <div className='mb-3 grid grid-cols-2 overflow-hidden rounded-lg border-l border-t border-white/10 bg-white/3 lg:grid-cols-4'>
        <Metric icon={Route} label='Distance' value={distanceValue} unit={distanceUnit} note={isLoop ? 'Ends where it starts' : 'Start to finish'} />
        <Metric icon={Timer} label='Easy pace time' value={hasLine ? String(easyMinutes) : '0'} unit='min' note={`At ${formatPace(EASY_PACE_SECONDS_PER_KM)} per km`} />
        <Metric icon={CornerUpRight} label='Turns' value={String(turnCount)} note='Called out to runners' />
        <Metric icon={MapPin} label='Points' value={String(draft.points.length)} note={`Of ${MAX_WAYPOINTS} allowed`} />
      </div>

      {isLoop && (
        <div className='mb-3 flex items-center gap-3 rounded-lg border border-white/10 bg-white/3 px-4 py-3'>
          <Repeat size={18} className='shrink-0 text-stride-yellow-accent' aria-hidden='true' />
          <div className='min-w-0 flex-1'>
            <p className='text-sm font-semibold text-white'>Laps</p>
            <p className='text-xs text-white/55 line-clamp-2'>
              {laps === 1 ? 'Once round the loop.' : `${formatDistance(distanceM * laps)} in total. Each lap is called out.`}
            </p>
          </div>
          <div className='flex shrink-0 items-center gap-1'>
            <button type='button' className={LAP_BUTTON} onClick={() => changeLaps(laps - 1)} disabled={busy || laps <= 1} aria-label='One lap fewer'>
              <Minus size={16} aria-hidden='true' />
            </button>
            <output aria-label='Laps' className='w-9 text-center font-mono text-xl font-bold tabular-nums text-white'>{laps}</output>
            <button type='button' className={LAP_BUTTON} onClick={() => changeLaps(laps + 1)} disabled={busy || laps >= MAX_LAPS} aria-label='One lap more'>
              <Plus size={16} aria-hidden='true' />
            </button>
          </div>
        </div>
      )}

      <div className='mb-3 flex items-center gap-3 rounded-lg border border-white/10 bg-white/3 px-4 py-3'>
        <Waypoints size={18} className='shrink-0 text-stride-yellow-accent' aria-hidden='true' />
        <label htmlFor='route-snap' className='min-w-0 flex-1'>
          <span className='block font-figtree text-sm font-medium text-white'>Follow roads and paths</span>
          <span className='block text-xs text-white/50'>Switch off to draw a straight line across open ground.</span>
        </label>
        <Switch id='route-snap' checked={snap} onCheckedChange={setSnap} label='Follow mapped roads and paths' />
      </div>

      <div role='group' aria-label='What a tap on the map does' className='mb-3 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-white/3 p-1'>
        {([
          { key: 'route', label: 'Draw route', icon: Route },
          { key: 'coins', label: coins.length > 0 ? `Drop coins · ${coins.length}` : 'Drop coins', icon: Coins },
        ] as const).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type='button'
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
            className={clsx(
              'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors',
              mode === key ? 'bg-stride-yellow-accent text-copy-black' : 'text-white/70 hover:bg-white/6 hover:text-white',
            )}
          >
            <Icon size={16} aria-hidden='true' />{label}
          </button>
        ))}
      </div>

      <div className='mb-3'>
        <PlaceSearch onPick={at => mapRef.current?.flyTo({ center: at, zoom: SEARCH_ZOOM })} />
      </div>

      <div className='relative overflow-hidden rounded-lg border border-white/10'>
        <div ref={container} className='h-[52dvh] min-h-80 w-full sm:h-[60vh] sm:min-h-96' role='application' aria-label='Route map. Tap or click to add a point.' />
        {routing && (
          <p className='pointer-events-none absolute left-3 top-3 inline-flex items-center gap-2 rounded-md bg-stride-purple-primary/90 px-3 py-1.5 text-xs font-medium text-white'>
            <Loader2 size={14} className='animate-spin' aria-hidden='true' />Drawing the stretch
          </p>
        )}
      </div>

      {notice && <p role='status' className='mt-3 rounded-md border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-sm text-amber-200'>{notice}</p>}

      <p className='mt-3 flex items-start gap-2 text-sm text-white/55'>
        <MousePointerClick size={16} className='mt-0.5 shrink-0 text-white/40' aria-hidden='true' />
        <span>
          {mode === 'coins'
            ? 'Tap the map to drop a coin. Drag a coin to move it, tap it to take it away. Runners collect a coin by passing within a few metres, so keep coins on the route.'
            : draft.points.length === 0
            ? 'Tap the map where the run starts, then tap along the way. Each tap adds a point.'
            : isLoop
              ? 'Loop closed: the chequered flag sits on the green start flag. Drag any point to adjust it.'
              : canClose
                ? 'Tap to add the next point. To make a loop, tap the green start flag and the finish snaps onto it.'
                : 'Tap to add the next point. Drag a point to move it. Use two fingers to move the map on a phone.'}
        </span>
      </p>

      <div className='mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-start'>
        <div className='flex flex-col items-stretch gap-1'>
          <button type='button' className={BUTTON} onClick={undo} disabled={!canUndo} aria-keyshortcuts={shortcuts.undoAria}>
            <Undo2 size={15} aria-hidden='true' />Undo
          </button>
          <Shortcut keys={shortcuts.undo} />
        </div>
        <div className='flex flex-col items-stretch gap-1'>
          <button type='button' className={BUTTON} onClick={redo} disabled={!canRedo} aria-keyshortcuts={shortcuts.redoAria}>
            <Redo2 size={15} aria-hidden='true' />Redo
          </button>
          <Shortcut keys={shortcuts.redo} />
        </div>
        <button type='button' className={BUTTON} onClick={() => first && addPoint(first.lng, first.lat)} disabled={busy || !canClose}>
          <Repeat size={15} aria-hidden='true' />Back to start
        </button>
        <button type='button' className={BUTTON} onClick={clear} disabled={busy || draft.points.length === 0}>
          <Trash2 size={15} aria-hidden='true' />Clear
        </button>
        <button type='button' className={BUTTON} onClick={() => setPreviewing(true)} disabled={busy || !hasLine}>
          <Eye size={15} aria-hidden='true' />Preview
        </button>
        {coins.length > 0 && (
          <button type='button' className={BUTTON} onClick={() => { setCoins([]); setDirty(true) }} disabled={busy}>
            <Coins size={15} aria-hidden='true' />Clear coins
          </button>
        )}
        {hasSaved && !inLibrary && (
          <button type='button' className={clsx(BUTTON, 'col-span-2 hover:border-red-300/60 hover:text-red-300 sm:ml-auto')} onClick={remove} disabled={busy}>
            Remove saved route
          </button>
        )}
      </div>

      <div className='mt-3 sm:flex sm:justify-end'>
        <button
          type='button'
          onClick={save}
          disabled={!canSave}
          className='inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-stride-yellow-accent px-5 text-sm font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:w-auto'
        >
          {saving ? <Loader2 size={16} className='animate-spin' aria-hidden='true' /> : <Save size={16} aria-hidden='true' />}
          {saving ? 'Saving' : hasLine ? `Save route · ${formatDistance(distanceM * laps)}` : 'Save route'}
        </button>
      </div>

      <RoutePoints points={draft.points} isLoop={isLoop} busy={busy} onMove={shiftPoint} onRemove={removePoint} />

      {!inLibrary && (
        <RouteLibrary
          initialRoutes={savedRoutes}
          tableMissing={savedRoutesMissing}
          canManage={canManageSavedRoutes}
          current={hasLine ? { ...joined, coins, laps } : null}
          busy={busy}
          onUse={placeSavedRoute}
        />
      )}

      {previewing && (
        <RunNavigator eventName={target.kind === 'event' ? target.eventName : name.trim() || 'New route'} eventHref='' path={joined.path} coins={coins} laps={laps} startsAt={target.kind === 'event' ? target.startsAt : null} posterUrl={target.kind === 'event' ? target.posterUrl : null} simulate onClose={() => setPreviewing(false)} />
      )}
    </div>
  )
}
