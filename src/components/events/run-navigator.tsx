'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { AttributionControl, Map as MapLibreMap, Marker, type GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import '@/components/maps/map-worker'
import { RunFloat } from '@/components/events/run-float'
import type { FloatCard, FloatIcon, FloatStat } from '@/lib/route/float-card'
import {
  ArrowLeft, ArrowUpLeft, ArrowUpRight, CornerUpLeft, CornerUpRight, Flag, Gauge, LocateFixed, Navigation,
  Coins, Pause, Play, Repeat, Route, RotateCcw, Signal, SignalHigh, SignalLow, SignalMedium, SignalZero, Square, Timer, ArrowUp, Undo2, Volume2, VolumeX, X, type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import NumberFlow from '@number-flow/react'
import {
  bearingDeg, buildTurns, cumulativeDistances, EASY_PACE_SECONDS_PER_KM, formatDistance, formatPace, haversineMeters,
  locateOnPath, pathUpTo, pointAtDistance, turnLabel, type LngLat, type TurnKind,
} from '@/lib/route/geo'
import { pickVoice } from '@/lib/route/voice'
import {
  boundsOf, lineFeature, themeAt, WAY_BACK_COLOR,
} from '@/components/maps/map-config'
import { coinElement, COIN_SOUND_URL } from '@/components/maps/coin-marker'
import { FLAT_MAP_OPTIONS, hideRaisedBuildings, scaleMarkersWithZoom, scalingMarker } from '@/components/maps/flat-map'
import { RunShare } from '@/components/events/run-share'
import { CheckeredFlag } from '@/components/ui/checkered-flag'
import { CHEERS, LAP_LINES, pickLine } from '@/lib/route/cheers'
import { RunPermissions, useLocationAccess } from '@/components/events/run-permissions'

const ROUTE_SOURCE = 'route'
const DONE_SOURCE = 'route-done'
const BACK_SOURCE = 'way-back'

/**
 * A runner this far from the line is still on the route: the line runs down
 * the middle of a road and the runner is on its edge or the pavement.
 */
const ROUTE_TOLERANCE_M = 10
/**
 * The phone's own stated GPS error is allowed on top of the tolerance, up to
 * this much, so a shaky fix on the route is not reported as leaving it.
 */
const MAX_GPS_ALLOWANCE_M = 15
/** Room left between the docked panel and what the camera centres on. */
const PANEL_GAP_PX = 12
const CHEER_SHOWN_MS = 7000
/** With no movement for this long, navigation pauses itself so a forgotten run does not drain the battery. */
const IDLE_PAUSE_MS = 10 * 60 * 1000
/** Less than this is standing still: GPS wanders a little even when the phone does not. */
const IDLE_MOVE_M = 25
const IDLE_CHECK_MS = 30_000
/** A finished run is kept under this key, plus the event's address, until the browser tab is closed. */
const FINISHED_RUN_KEY = 'stride:finished-run:'
const DUCKY_BASE = 'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets'
/** The banner for a milestone: a big figure, Ducky, and a short line. */
type Cheer = { figure: string; ducky: number; line: string }
/** Ducky's pose on a kilometre split. */
const SPLIT_DUCKY = 3
/** A coin comes into view this far ahead, and is collected this close. */
const COIN_VISIBLE_M = 150
const COIN_COLLECT_M = 12
const COIN_TAKEN_MS = 500
const COIN_APPEAR = 'motion-safe:animate-[coinAppear_.4s_ease-out_both]'
const COIN_TAKEN = 'animate-[coinTaken_.5s_ease-out_forwards]'
type MapCoin = { at: LngLat; marker: Marker; face: HTMLImageElement; shown: boolean; taken: boolean }
/** Navigation begins once the runner is this close to the start point. */
const START_RADIUS_M = 15
/** While the runner stays off the route, the way back is said again this often. */
const OFF_ROUTE_REMIND_MS = 20_000
const COMPASS_POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const
/** The way-back arrow, turned in eighths of a circle. */
const ARROW_TURNS = ['rotate-0', 'rotate-45', 'rotate-90', 'rotate-135', 'rotate-180', '-rotate-135', '-rotate-90', '-rotate-45'] as const
const COMPASS_LETTERS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
const eighth = (degrees: number) => Math.round((((degrees % 360) + 360) % 360) / 45) % 8

/** A fix worse than this says nothing useful about which street the runner is on. */
const MAX_USABLE_ACCURACY_M = 100
/** Consecutive off-route fixes before the runner is told, so one GPS jump is not an alarm. */
const OFF_ROUTE_FIXES = 2
/** The run is only complete this close to the finish point. */
const FINISH_M = 5
/** A lap line is counted from this far out, and the finish is watched for from here. */
const LAP_LINE_M = 25
/** Within this of the start, a first fix is placed at the start of the route, not its end. */
const NEAR_START_M = 60
/** A turn is called out once on approach and once at the bend. */
const ANNOUNCE_AHEAD_M = 80
const ANNOUNCE_NOW_M = 25
const FOLLOW_ZOOM = 17
const LOOK_AHEAD_FOR_HEADING_M = 20
/** Pace over the first few metres is noise, so it is shown only after this. */
const MIN_DISTANCE_FOR_PACE_M = 100
/** A touch slower than the default reads as calmer and is easier to catch mid-run. */
const SPEECH_RATE = 0.95
// The admin preview's pretend runner: about four times running pace.
const SIMULATED_STEP_M = 12
const SIMULATED_TICK_MS = 1000
const SIMULATED_ACCURACY_M = 5

type Phase = 'preview' | 'permissions' | 'locating' | 'approach' | 'active' | 'finished'

/** What the latest usable GPS fix says about the runner. */
type Progress = {
  /** Metres of the route covered. Only moves while the runner is on the route. */
  along: number
  /** Metres between the runner and the route. */
  offset: number
  offRoute: boolean
  /** Compass bearing from the runner to the nearest point of the route. */
  backBearing: number
  /** The same direction as the runner sees it: 0 is straight up the screen. */
  backOnScreen: number
}

const TURN_ICONS: Record<TurnKind, LucideIcon> = {
  'slight-left': ArrowUpLeft,
  left: CornerUpLeft,
  'sharp-left': CornerUpLeft,
  'slight-right': ArrowUpRight,
  right: CornerUpRight,
  'sharp-right': CornerUpRight,
  'u-turn': Undo2,
}

const LOCATION_UNAVAILABLE = 'Can’t find your location. Step out to open sky and tap Start again.'

function dot(className: string, label: string): HTMLDivElement {
  const el = document.createElement('div')
  el.className = className
  el.setAttribute('aria-label', label)
  return el
}

/**
 * The runner's marker: a dot, and behind it a beam that fans out the way the
 * phone is facing. The beam stays hidden until the phone reports a heading.
 */
function runnerElement(): { element: HTMLDivElement; beam: HTMLDivElement } {
  const element = document.createElement('div')
  element.className = 'size-5'
  element.setAttribute('aria-label', 'You are here')
  const beam = document.createElement('div')
  beam.className = 'absolute bottom-1/2 left-1/2 hidden h-16 w-20 -translate-x-1/2 bg-linear-to-t from-sky-500/70 to-sky-500/0 [clip-path:polygon(50%_100%,0_0,100%_0)]'
  const core = document.createElement('div')
  core.className = 'absolute inset-0 rounded-full border-[3px] border-white bg-sky-500 shadow-lg'
  element.append(beam, core)
  return { element, beam }
}

/** Compass heading in degrees from north, or null when the event carries none. */
function compassHeading(event: DeviceOrientationEvent): number | null {
  // iOS reports a ready-made compass heading; Android reports `alpha`, which
  // runs the other way round and is only a compass reading when `absolute`.
  const ios = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading
  if (typeof ios === 'number' && Number.isFinite(ios)) return ios
  if (event.absolute && event.alpha !== null) return (360 - event.alpha) % 360
  return null
}

type GpsSignal = { label: string; icon: LucideIcon; tone: string }

/**
 * GPS strength, read from how far off the phone says its fix may be. A phone
 * under open sky is within about 10 m; trees and tall buildings push that up.
 */
function gpsSignal(accuracy: number | null): GpsSignal {
  if (accuracy === null) return { label: 'Searching', icon: SignalZero, tone: 'text-white/60' }
  if (accuracy <= 10) return { label: 'Strong', icon: Signal, tone: 'text-emerald-300' }
  if (accuracy <= 25) return { label: 'Good', icon: SignalHigh, tone: 'text-emerald-300' }
  if (accuracy <= 50) return { label: 'Fair', icon: SignalMedium, tone: 'text-amber-300' }
  return { label: 'Weak', icon: SignalLow, tone: 'text-red-300' }
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0')
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`
}

/** "3.7 km" as its number and its unit, so the number can be set large. */
function splitDistance(meters: number): { value: string; unit: string } {
  const [value, unit] = formatDistance(meters).split(' ')
  return { value, unit }
}

function Tile({ icon: Icon, label, value, unit }: { icon: LucideIcon; label: string; value: string; unit?: string }) {
  return (
    <div className='min-w-0 border-r border-white/10 px-3 py-2.5 last:border-r-0'>
      <p className='flex items-center gap-1.5 text-[11px] font-medium text-white/55'>
        <Icon size={13} className='shrink-0 text-stride-yellow-accent' aria-hidden='true' />{label}
      </p>
      <p className='mt-1.5 font-mono text-2xl font-bold leading-none tracking-tight tabular-nums text-white'>
        {value}
        {unit && <span className='ml-1 text-xs font-medium text-white/50'>{unit}</span>}
      </p>
    </div>
  )
}

function Tiles({ children }: { children: React.ReactNode }) {
  return <div className='grid grid-cols-3 overflow-hidden rounded-lg border border-white/10 bg-white/5'>{children}</div>
}

export type RunNavigatorProps = {
  eventName: string
  /** Where "back" and "done" lead. */
  eventHref: string
  /** What the back arrow is called, when it does not lead to an event. */
  backLabel?: string
  /** Where a finished run is kept for this tab, when `eventHref` is not particular to the route. */
  runKey?: string
  path: LngLat[]
  /** Given when the screen is an overlay (the admin preview): back and done close it instead of navigating. */
  onClose?: () => void
  /** Move a pretend runner along the route instead of reading this device's location. */
  simulate?: boolean
  /** Spots to collect along the way, for fun. */
  coins?: LngLat[]
  /** When the run starts. A run in the dark hours gets the dark map. */
  startsAt?: string | null
  /** The event's poster, offered as one of the share card styles. */
  posterUrl?: string | null
  /** Times round the route. More than 1 only for a loop. */
  laps?: number
}

/** A finished run's numbers, as shown and shared. */
type RunSummary = { distance: string; distanceKm: string; time: string; pace: string; coins: string | null }

/** The run finished earlier in this browser tab, if any. Nothing about a run is stored anywhere else. */
function readFinishedRun(key: string): RunSummary | null {
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? 'null')
    if (!stored || typeof stored !== 'object') return null
    const run = stored as Record<string, unknown>
    const text = (value: unknown): value is string => typeof value === 'string' && value.length <= 24
    if (!text(run.distance) || !text(run.distanceKm) || !text(run.time) || !text(run.pace)) return null
    return { distance: run.distance, distanceKm: run.distanceKm, time: run.time, pace: run.pace, coins: text(run.coins) ? run.coins : null }
  } catch {
    // Private browsing can refuse storage: the run is then simply not kept.
    return null
  }
}

const NO_COINS: LngLat[] = []

// Each part of the screen settles in when navigation starts or stops; the
// keyframes live in globals.css. Skipped for people who ask for less motion.
const RISE = 'motion-safe:animate-[navRise_.5s_cubic-bezier(.2,.8,.2,1)_both]'
const DROP = 'motion-safe:animate-[navDrop_.45s_cubic-bezier(.2,.8,.2,1)_both]'

function BigStat({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className='min-w-0 text-center'>
      <p className='font-mono text-xl font-black leading-none tabular-nums'>{children}</p>
      <p className='mt-1 flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-70'>
        <Icon size={12} aria-hidden='true' />{label}
      </p>
    </div>
  )
}

const TWO_DIGITS = { minimumIntegerDigits: 2 } as const
const TWO_DECIMALS = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const
const ONE_DECIMAL = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const

/** Minutes and seconds with digits that roll, as the event countdown's do. Dashes while there is nothing to show. */
function RollingClock({ seconds }: { seconds: number | null }) {
  if (seconds === null) return <>--</>
  const whole = Math.max(0, Math.round(seconds))
  return (
    <>
      <NumberFlow value={Math.floor(whole / 60)} />:<NumberFlow value={whole % 60} format={TWO_DIGITS} />
    </>
  )
}

const HEADER_BUTTON = 'inline-flex size-11 shrink-0 items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/8 hover:text-white'
const DONE_BUTTON = 'mt-1 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md text-sm font-semibold text-white/70 transition-colors hover:text-white'

export function RunNavigator({ eventName, eventHref, path, onClose, simulate = false, coins = NO_COINS, startsAt = null, posterUrl = null, laps = 1, backLabel = 'Back to the event', runKey }: RunNavigatorProps) {
  const container = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const cheerTimer = useRef<number | null>(null)
  const [cheer, setCheer] = useState<Cheer | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const runnerMarker = useRef<Marker | null>(null)
  const watchId = useRef<number | null>(null)
  const wakeLock = useRef<WakeLockSentinel | null>(null)
  const simulation = useRef<number | null>(null)
  const beamRef = useRef<HTMLDivElement | null>(null)
  const headingRef = useRef<number | null>(null)
  // The position callback outlives renders, so what it must remember between
  // fixes lives in refs, and what the screen shows is copied into state.
  const lastAlong = useRef<number | null>(null)
  const offRouteFixes = useRef(0)
  const lastOffRouteCall = useRef(0)
  /** Metres to the start while the runner has yet to reach the route; null once they have. */
  const awayRef = useRef<number | null>(null)
  const [awayFromStart, setAwayFromStart] = useState<number | null>(null)
  const rejoinMarker = useRef<Marker | null>(null)
  const wasOffRoute = useRef(false)
  const announced = useRef(new Set<string>())
  const mutedRef = useRef(false)
  const followingRef = useRef(true)
  const startedAtRef = useRef<number | null>(null)
  /** Where and when the runner last really moved. */
  const lastMove = useRef<{ point: LngLat; at: number } | null>(null)
  const pausedAt = useRef<number | null>(null)
  const headingLabel = useRef<HTMLSpanElement>(null)
  /** The runner has come within sight of the finish on the last lap. */
  const nearFinish = useRef(false)
  const mapCoins = useRef<MapCoin[]>([])
  const coinSound = useRef<HTMLAudioElement | null>(null)
  const [collected, setCollected] = useState(0)
  // Day or night map, settled once: by the run's start time when it is known,
  // else by the clock now.
  const [theme] = useState(() => themeAt(startsAt ? new Date(startsAt) : new Date()))

  const finishedRunKey = `${FINISHED_RUN_KEY}${runKey ?? eventHref}`
  // This screen only ever renders in the browser. A test run in the editor is never kept.
  const [keptRun, setKeptRun] = useState<RunSummary | null>(() => (simulate ? null : readFinishedRun(finishedRunKey)))
  const [phase, setPhase] = useState<Phase>(() => (keptRun ? 'finished' : 'preview'))
  const lapRef = useRef(1)
  const lastBannerAt = useRef(0)
  const [lap, setLap] = useState(1)
  const [progress, setProgress] = useState<Progress | null>(null)
  /** How far off the latest GPS fix may be, in metres; null while there is no fix. */
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [locationAccess, setLocationAccess] = useLocationAccess()
  const [muted, setMuted] = useState(false)
  const [following, setFollowing] = useState(true)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [now, setNow] = useState(0)

  const cum = useMemo(() => cumulativeDistances(path), [path])
  const turns = useMemo(() => buildTurns(path, cum), [path, cum])
  const total = cum[cum.length - 1] ?? 0

  const speak = useCallback((text: string) => {
    if (mutedRef.current || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    // The phone's most natural English voice; its default is usually an old robotic one.
    const voice = pickVoice(window.speechSynthesis.getVoices())
    if (voice) utterance.voice = voice
    utterance.lang = voice?.lang ?? 'en-IN'
    utterance.rate = SPEECH_RATE
    window.speechSynthesis.speak(utterance)
  }, [])

  // Browsers load their voice list late; asking early means it is ready by the first prompt.
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const synth = window.speechSynthesis
    const load = () => { synth.getVoices() }
    load()
    synth.addEventListener('voiceschanged', load)
    return () => synth.removeEventListener('voiceschanged', load)
  }, [])

  // ── Map ────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!container.current) return
    const map = new MapLibreMap({
      container: container.current,
      style: theme.styleUrl,
      bounds: boundsOf(path),
      fitBoundsOptions: { padding: 56 },
      ...FLAT_MAP_OPTIONS,
      // Added by hand below, at the top: the bottom of the map sits under the numbers panel.
      attributionControl: false,
    })
    map.addControl(new AttributionControl({ compact: true }), 'top-left')
    scaleMarkersWithZoom(map)
    map.on('load', () => {
      hideRaisedBuildings(map)
      // The night map's own colours are near black; these lift them so roads and paths show.
      for (const [layer, property, value] of theme.paint) {
        if (map.getLayer(layer)) map.setPaintProperty(layer, property, value)
      }
      map.addSource(ROUTE_SOURCE, { type: 'geojson', data: lineFeature(path) })
      map.addSource(DONE_SOURCE, { type: 'geojson', data: lineFeature([]) })
      const layout = { 'line-join': 'round', 'line-cap': 'round' } as const
      map.addLayer({ id: 'route-edge', type: 'line', source: ROUTE_SOURCE, layout, paint: { 'line-color': theme.edge, 'line-width': 10 } })
      map.addLayer({ id: 'route-line', type: 'line', source: ROUTE_SOURCE, layout, paint: { 'line-color': theme.route, 'line-width': 6 } })
      map.addLayer({ id: 'route-done', type: 'line', source: DONE_SOURCE, layout, paint: { 'line-color': theme.done, 'line-width': 6 } })
      map.addSource(BACK_SOURCE, { type: 'geojson', data: lineFeature([]) })
      map.addLayer({ id: 'way-back', type: 'line', source: BACK_SOURCE, layout, paint: { 'line-color': WAY_BACK_COLOR, 'line-width': 4, 'line-dasharray': [1, 2] } })
      new Marker({ element: scalingMarker(dot('size-4 rounded-full border-2 border-white bg-emerald-500 shadow-md', 'Start')) })
        .setLngLat(path[0]).addTo(map)
      new Marker({ element: scalingMarker(dot('size-4 rounded-full border-2 border-white bg-stride-yellow-accent shadow-md', 'Finish')) })
        .setLngLat(path[path.length - 1]).addTo(map)
    })
    // The compass dial turns against the map, so its N always marks real north.
    map.on('rotate', () => {
      map.getContainer().parentElement?.style.setProperty('--map-bearing', String(map.getBearing()))
    })
    // The runner moved the map by hand: stop pulling it back under them.
    map.on('dragstart', () => {
      followingRef.current = false
      setFollowing(false)
    })
    // Made now, put on the map only as the runner comes near each one.
    mapCoins.current = coins.map((at, index) => {
      const { element, face } = coinElement('xs', `Coin ${index + 1}`)
      return { at, face, marker: new Marker({ element }).setLngLat(at), shown: false, taken: false }
    })
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      runnerMarker.current = null
      rejoinMarker.current = null
      beamRef.current = null
      mapCoins.current = []
    }
  }, [path, coins, theme])

  // ── Coins ──────────────────────────────────────────────────────────────────
  const updateCoins = useCallback((point: LngLat, reach: number) => {
    const map = mapRef.current
    if (!map) return
    let gained = 0
    for (const coin of mapCoins.current) {
      if (coin.taken) continue
      const distance = haversineMeters(point, coin.at)
      if (distance <= reach) {
        coin.taken = true
        gained += 1
        if (!coin.shown) coin.marker.addTo(map)
        coin.face.classList.remove(...COIN_APPEAR.split(' '))
        coin.face.classList.add(COIN_TAKEN)
        window.setTimeout(() => coin.marker.remove(), COIN_TAKEN_MS)
      } else if (distance <= COIN_VISIBLE_M && !coin.shown) {
        coin.shown = true
        coin.face.classList.add(...COIN_APPEAR.split(' '))
        coin.marker.addTo(map)
      } else if (distance > COIN_VISIBLE_M && coin.shown) {
        coin.shown = false
        coin.marker.remove()
      }
    }
    if (gained === 0) return
    setCollected(count => count + gained)
    navigator.vibrate?.(40)
    const sound = coinSound.current
    if (sound && !mutedRef.current) {
      sound.currentTime = 0
      void sound.play().catch(() => undefined)
    }
  }, [])

  const resetCoins = useCallback(() => {
    for (const coin of mapCoins.current) {
      coin.marker.remove()
      coin.face.classList.remove(COIN_TAKEN)
      coin.shown = false
      coin.taken = false
    }
    setCollected(0)
  }, [])

  // ── Screen and clock ───────────────────────────────────────────────────────
  const holdScreenOn = useCallback(async () => {
    try {
      wakeLock.current = (await navigator.wakeLock?.request('screen')) ?? null
    } catch {
      // Refused (low battery, or the page is hidden). Navigation still works;
      // the runner just has to keep the screen awake themselves.
    }
  }, [])

  const tracking = phase === 'locating' || phase === 'approach' || phase === 'active'

  useEffect(() => {
    if (!tracking || paused) return
    // The browser drops the wake lock whenever the page is hidden.
    const onVisible = () => { if (document.visibilityState === 'visible') void holdScreenOn() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [tracking, paused, holdScreenOn])

  useEffect(() => {
    if (phase !== 'active' || paused) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [phase, paused])

  const stopTracking = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    watchId.current = null
    if (simulation.current !== null) window.clearInterval(simulation.current)
    simulation.current = null
    void wakeLock.current?.release().catch(() => undefined)
    wakeLock.current = null
  }, [])

  useEffect(() => stopTracking, [stopTracking])

  // ── Compass ────────────────────────────────────────────────────────────────
  const showHeading = useCallback((heading: number) => {
    headingRef.current = heading
    runnerMarker.current?.setRotation(heading)
    // Written straight to the page: the heading changes many times a second.
    if (headingLabel.current) headingLabel.current.textContent = `${Math.round(((heading % 360) + 360) % 360)}° ${COMPASS_LETTERS[eighth(heading)]}`
    beamRef.current?.classList.remove('hidden')
  }, [])

  const onOrientation = useCallback((event: DeviceOrientationEvent) => {
    const heading = compassHeading(event)
    // A phone held sideways reports its heading a quarter turn off.
    if (heading !== null) showHeading((heading + (screen.orientation?.angle ?? 0)) % 360)
  }, [showHeading])

  const stopCompass = useCallback(() => {
    window.removeEventListener('deviceorientationabsolute', onOrientation as EventListener)
    window.removeEventListener('deviceorientation', onOrientation)
  }, [onOrientation])

  /** Must run inside a tap: iOS only asks for motion access from one. */
  const startCompass = useCallback(() => {
    if (!('DeviceOrientationEvent' in window)) return
    const listen = () => {
      window.addEventListener('deviceorientationabsolute', onOrientation as EventListener)
      window.addEventListener('deviceorientation', onOrientation)
    }
    const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<PermissionState> }).requestPermission
    if (typeof ask !== 'function') {
      listen()
      return
    }
    // Declined: navigation works as before, just without the beam.
    ask().then(answer => { if (answer === 'granted') listen() }).catch(() => undefined)
  }, [onOrientation])

  useEffect(() => stopCompass, [stopCompass])

  // The map runs under the docked panel, so its camera is told how much of the
  // bottom is covered: the runner and the route are then centred in what shows.
  useEffect(() => {
    const map = mapRef.current
    const card = panel.current
    if (!map || !card) return
    const apply = () => {
      map.setPadding({ top: 0, left: 0, right: 0, bottom: card.offsetHeight + PANEL_GAP_PX })
      if (phase === 'preview') map.fitBounds(boundsOf(path), { padding: 40, pitch: 0, bearing: 0 })
    }
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(card)
    return () => observer.disconnect()
  }, [phase, path])

  useEffect(() => () => {
    if (cheerTimer.current !== null) window.clearTimeout(cheerTimer.current)
  }, [])

  // ── Position ───────────────────────────────────────────────────────────────
  const onFix = useCallback((point: LngLat, accuracy: number) => {
    const map = mapRef.current

    if (map) {
      if (!runnerMarker.current) {
        const { element, beam } = runnerElement()
        beamRef.current = beam
        // Turned relative to the map, so the beam points at the real-world
        // heading however the map itself is rotated.
        runnerMarker.current = new Marker({ element, rotationAlignment: 'map' }).setLngLat(point).addTo(map)
        if (headingRef.current !== null) showHeading(headingRef.current)
      } else {
        runnerMarker.current.setLngLat(point)
      }
    }

    setAccuracy(accuracy)
    if (accuracy > MAX_USABLE_ACCURACY_M) {
      return
    }
    if (!lastMove.current || haversineMeters(point, lastMove.current.point) >= IDLE_MOVE_M) {
      lastMove.current = { point, at: Date.now() }
    }

    // Navigation begins at the start point, or anywhere on the route for a
    // runner who opens this part-way round. From anywhere else (at home, on
    // the way there) the runner is shown how far the start is, and the clock
    // and the turn calls wait.
    if (startedAtRef.current === null && !simulate) {
      const allowance = Math.min(accuracy, MAX_GPS_ALLOWANCE_M)
      const toStart = haversineMeters(point, path[0])
      const reached = toStart <= START_RADIUS_M + allowance
        || locateOnPath(path, cum, point, null).offset <= ROUTE_TOLERANCE_M + allowance
      const startLine = mapRef.current?.getSource<GeoJSONSource>(BACK_SOURCE)
      if (!reached) {
        void startLine?.setData(lineFeature([point, path[0]]))
        if (awayRef.current === null) {
          mapRef.current?.fitBounds(boundsOf([point, ...path]), { padding: 56, pitch: 0, bearing: 0 })
          speak('You are not near the start of the route. Go to the green start point to begin.')
        }
        awayRef.current = toStart
        setAwayFromStart(toStart)
        setPhase('approach')
        return
      }
      if (awayRef.current !== null) {
        void startLine?.setData(lineFeature([]))
        speak('You are at the route. Navigation started.')
        awayRef.current = null
        setAwayFromStart(null)
      }
    }

    updateCoins(point, COIN_COLLECT_M + Math.min(accuracy, MAX_GPS_ALLOWANCE_M))

    // A loop starts and ends at the same spot. Standing there before the run,
    // the runner is at the start of the line, not its end.
    const first = lastAlong.current === null
    const hint = first && haversineMeters(point, path[0]) <= NEAR_START_M ? 0 : lastAlong.current
    const located = locateOnPath(path, cum, point, hint)
    const onRoute = located.offset <= ROUTE_TOLERANCE_M + Math.min(accuracy, MAX_GPS_ALLOWANCE_M)

    if (onRoute) {
      lastAlong.current = located.along
      offRouteFixes.current = 0
    } else {
      offRouteFixes.current += 1
    }
    const along = lastAlong.current ?? 0
    const offRoute = !onRoute && offRouteFixes.current >= OFF_ROUTE_FIXES
    // Over every lap: what the splits, the pace and the encouragement go by.
    const covered = (lapRef.current - 1) * total + along
    const wholeRun = total * laps

    // The way back: the nearest point of the route, marked on the map and
    // joined to the runner with a dashed line.
    const rejoin = pointAtDistance(path, cum, located.along)
    const backBearing = bearingDeg(point, rejoin)
    void map?.getSource<GeoJSONSource>(BACK_SOURCE)?.setData(lineFeature(offRoute ? [point, rejoin] : []))
    if (map && offRoute) {
      rejoinMarker.current ??= new Marker({
        element: dot('size-5 animate-pulse rounded-full border-4 border-red-600 bg-white shadow-lg', 'Rejoin the route here'),
      })
      rejoinMarker.current.setLngLat(rejoin).addTo(map)
    } else {
      rejoinMarker.current?.remove()
    }

    const now = Date.now()
    if (offRoute && (!wasOffRoute.current || now - lastOffRouteCall.current >= OFF_ROUTE_REMIND_MS)) {
      if (!wasOffRoute.current) navigator.vibrate?.([200, 100, 200])
      lastOffRouteCall.current = now
      const metres = Math.max(10, Math.round(located.offset / 10) * 10)
      speak(`You are off the route. Go back to the route, ${metres} metres to the ${COMPASS_POINTS[eighth(backBearing)]}.`)
    } else if (!offRoute && wasOffRoute.current && onRoute) {
      speak('Back on the route.')
    }
    if (offRoute || onRoute) wasOffRoute.current = offRoute

    // Milestones, each said and shown once: every whole kilometre with the
    // pace so far, and a word of encouragement at set shares of the route.
    const said: string[] = []
    let banner: Cheer | null = null
    // A lap line crossed with more laps to come: count it, and start the next from the top.
    const lapDone = onRoute && !first && along >= total - LAP_LINE_M && lapRef.current < laps
    if (lapDone) {
      const done = lapRef.current
      const left = laps - done
      lapRef.current = done + 1
      setLap(done + 1)
      lastAlong.current = 0
      // The same turns are called again on the next lap.
      for (const key of announced.current) if (!key.startsWith('km:') && !key.startsWith('cheer:')) announced.current.delete(key)
      said.unshift(`${done} ${done === 1 ? 'lap' : 'laps'} completed. ${left} more to go.`)
      banner = { figure: `Lap ${done}/${laps}`, ducky: SPLIT_DUCKY, line: `${left} more to go. ${pickLine(LAP_LINES)}` }
    }
    const km = Math.floor(covered / 1000)
    if (onRoute && km >= 1 && !announced.current.has(`km:${km}`) && startedAtRef.current !== null) {
      announced.current.add(`km:${km}`)
      const secondsPerKm = Math.round((now - startedAtRef.current) / covered)
      said.push(`${km} ${km === 1 ? 'kilometre' : 'kilometres'} done. Pace ${Math.floor(secondsPerKm / 60)} minutes ${secondsPerKm % 60} seconds per kilometre.`)
      banner ??= { figure: `${km} km`, ducky: SPLIT_DUCKY, line: `Pace ${formatPace(secondsPerKm)} per km` }
    }
    // Held back while another message is still up, so one is not cut short by the next.
    const quiet = now - lastBannerAt.current >= CHEER_SHOWN_MS
    const due = onRoute && quiet && !lapDone && wholeRun > 0 ? CHEERS.filter(c => covered / wholeRun >= c.at && !announced.current.has(`cheer:${c.at}`)) : []
    const reached = due[due.length - 1]
    if (reached) {
      for (const c of due) announced.current.add(`cheer:${c.at}`)
      const line = pickLine(reached.lines)
      const percent = Math.round(reached.at * 100)
      said.push(`${percent} percent done. ${line}`)
      banner = { figure: `${percent}%`, ducky: reached.ducky, line }
    }
    if (banner) {
      lastBannerAt.current = now
      speak(said.join(' '))
      setCheer(banner)
      if (cheerTimer.current !== null) window.clearTimeout(cheerTimer.current)
      cheerTimer.current = window.setTimeout(() => setCheer(null), CHEER_SHOWN_MS)
    }

    if (onRoute) {
      const index = turns.findIndex(turn => turn.along > along + 5)
      const turn = turns[index]
      if (turn) {
        const ahead = turn.along - along
        if (ahead <= ANNOUNCE_NOW_M && !announced.current.has(`${index}:now`)) {
          announced.current.add(`${index}:now`).add(`${index}:ahead`)
          speak(`${turnLabel(turn.kind)}.`)
        } else if (ahead <= ANNOUNCE_AHEAD_M && !announced.current.has(`${index}:ahead`)) {
          announced.current.add(`${index}:ahead`)
          speak(`In ${Math.round(ahead / 10) * 10} metres, ${turnLabel(turn.kind).toLowerCase()}.`)
        }
      }
    }

    // Relative to the way the phone faces when it says; otherwise to the map as drawn.
    const up = headingRef.current ?? map?.getBearing() ?? 0
    setProgress({ along, offset: located.offset, offRoute, backBearing, backOnScreen: backBearing - up })

    if (map) {
      void map.getSource<GeoJSONSource>(DONE_SOURCE)?.setData(lineFeature(pathUpTo(path, cum, along)))
      if (followingRef.current) {
        const heading = bearingDeg(pointAtDistance(path, cum, along), pointAtDistance(path, cum, along + LOOK_AHEAD_FOR_HEADING_M))
        map.easeTo({ center: point, zoom: FOLLOW_ZOOM, bearing: onRoute ? heading : map.getBearing(), duration: 800 })
      }
    }

    // On the final approach the finish is judged against the finish point itself.
    // On a loop the start and the end are one spot, so a runner crossing the
    // line can be placed back at the start of it: that counts as crossing too.
    const lastLapNow = lapRef.current >= laps && !lapDone
    if (lastLapNow && onRoute && !first && along >= total - LAP_LINE_M) nearFinish.current = true
    const atFinish = along >= total - FINISH_M
      || (nearFinish.current && (haversineMeters(point, path[path.length - 1]) <= FINISH_M || along < LAP_LINE_M))
    if (lastLapNow && onRoute && !first && atFinish) {
      stopTracking()
      // The finish screen takes over from any message still showing.
      if (cheerTimer.current !== null) window.clearTimeout(cheerTimer.current)
      setCheer(null)
      speak('Route complete. Well run.')
      setNow(Date.now())
      setPhase('finished')
      return
    }
    // The first usable fix starts the clock.
    if (startedAtRef.current === null) {
      startedAtRef.current = Date.now()
      setStartedAt(startedAtRef.current)
      setNow(startedAtRef.current)
      setPhase('active')
    }
  }, [path, cum, turns, total, laps, speak, stopTracking, showHeading, simulate, updateCoins])

  const onPosition = useCallback((position: GeolocationPosition) => {
    onFix([position.coords.longitude, position.coords.latitude], position.coords.accuracy)
  }, [onFix])

  const onPositionError = useCallback((failure: GeolocationPositionError) => {
    // Once running, a lost signal is a passing problem: keep the watch alive.
    if (failure.code !== failure.PERMISSION_DENIED && lastAlong.current !== null) {
      setAccuracy(null)
      return
    }
    stopTracking()
    if (failure.code === failure.PERMISSION_DENIED) {
      // Back to the permissions step, which explains how to unblock it.
      setLocationAccess('blocked')
      setPhase('permissions')
      return
    }
    setError(LOCATION_UNAVAILABLE)
    setPhase('preview')
  }, [stopTracking, setLocationAccess])

  const watchLocation = useCallback(() => {
    watchId.current = navigator.geolocation.watchPosition(onPosition, onPositionError, {
      enableHighAccuracy: true, maximumAge: 1000, timeout: 20_000,
    })
  }, [onPosition, onPositionError])

  // ── Pausing a forgotten run ────────────────────────────────────────────────
  // GPS and an always-on screen are what drain a battery. The run so far is
  // kept, so the runner picks up where they were.
  const pause = useCallback(() => {
    stopTracking()
    stopCompass()
    window.speechSynthesis?.cancel()
    pausedAt.current = Date.now()
    setPaused(true)
  }, [stopTracking, stopCompass])

  const resume = () => {
    // The clock does not count the time spent paused.
    if (startedAtRef.current !== null && pausedAt.current !== null) {
      startedAtRef.current += Date.now() - pausedAt.current
      setStartedAt(startedAtRef.current)
    }
    pausedAt.current = null
    lastMove.current = null
    setNow(Date.now())
    setPaused(false)
    speak('Navigation resumed.')
    void holdScreenOn()
    startCompass()
    watchLocation()
  }

  useEffect(() => {
    if (!tracking || paused || simulate) return
    const check = () => {
      if (lastMove.current && Date.now() - lastMove.current.at >= IDLE_PAUSE_MS) pause()
    }
    // A hidden tab's timers can be held back, so it is checked again the moment the runner returns.
    const timer = window.setInterval(check, IDLE_CHECK_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [tracking, paused, simulate, pause])

  /** Navigation only begins once location is allowed; until then the runner is shown what to allow. */
  const start = () => {
    setError(null)
    if (simulate || locationAccess === 'allowed') begin()
    else setPhase('permissions')
  }

  const begin = () => {
    setError(null)
    setProgress(null)
    setAccuracy(null)
    lastAlong.current = null
    offRouteFixes.current = 0
    wasOffRoute.current = false
    rejoinMarker.current?.remove()
    void mapRef.current?.getSource<GeoJSONSource>(BACK_SOURCE)?.setData(lineFeature([]))
    awayRef.current = null
    setAwayFromStart(null)
    announced.current.clear()
    setCheer(null)
    resetCoins()
    lapRef.current = 1
    setLap(1)
    nearFinish.current = false
    if (coins.length > 0) {
      // Loaded inside this tap, which is what lets a phone play it later.
      coinSound.current ??= new Audio(COIN_SOUND_URL)
      coinSound.current.load()
    }
    followingRef.current = true
    setFollowing(true)
    startedAtRef.current = null
    setStartedAt(null)
    setPhase('locating')
    // Speech has to begin from a tap before iOS lets the page talk later.
    speak('Navigation started.')
    if (simulate) {
      // A pretend runner moving down the route, so an admin at a desk can
      // check the turn prompts before run day.
      let along = 0
      simulation.current = window.setInterval(() => {
        onFix(pointAtDistance(path, cum, along), SIMULATED_ACCURACY_M)
        // The pretend runner faces the way the route goes.
        showHeading(bearingDeg(pointAtDistance(path, cum, along), pointAtDistance(path, cum, along + LOOK_AHEAD_FOR_HEADING_M)))
        // Round again from the top after each lap line.
        along = along >= total ? 0 : Math.min(total, along + SIMULATED_STEP_M)
      }, SIMULATED_TICK_MS)
      return
    }
    // Standing at the start waiting counts from now.
    lastMove.current = { point: path[0], at: Date.now() }
    void holdScreenOn()
    startCompass()
    watchLocation()
  }

  const stop = () => {
    stopTracking()
    stopCompass()
    rejoinMarker.current?.remove()
    void mapRef.current?.getSource<GeoJSONSource>(BACK_SOURCE)?.setData(lineFeature([]))
    awayRef.current = null
    setAwayFromStart(null)
    window.speechSynthesis?.cancel()
    pausedAt.current = null
    setPaused(false)
    setPhase('preview')
    mapRef.current?.fitBounds(boundsOf(path), { padding: 56, pitch: 0, bearing: 0 })
  }

  const recenter = () => {
    followingRef.current = true
    setFollowing(true)
    const at = runnerMarker.current?.getLngLat()
    if (at) mapRef.current?.easeTo({ center: at, zoom: FOLLOW_ZOOM })
  }

  const toggleMute = () => {
    mutedRef.current = !muted
    if (!muted) window.speechSynthesis?.cancel()
    setMuted(!muted)
  }

  // ── What to show ──────────────────────────────────────────────────────────
  const along = progress?.along ?? 0
  const nextTurn = turns.find(turn => turn.along > along + 5)
  const elapsedMs = startedAt !== null ? now - startedAt : 0
  const elapsed = formatElapsed(elapsedMs)
  // Milliseconds per metre is the same figure as seconds per kilometre.
  // Over every lap, where `along` is only the lap being run.
  const wholeRun = total * laps
  const covered = (lap - 1) * total + along
  const paceSeconds = covered >= MIN_DISTANCE_FOR_PACE_M ? elapsedMs / covered : null
  const pace = paceSeconds !== null ? formatPace(paceSeconds) : '--'
  const remaining = Math.max(0, wholeRun - covered)
  const hasCoins = coins.length > 0
  const hasLaps = laps > 1
  const lastLap = lap >= laps
  const percent = wholeRun > 0 ? Math.min(100, Math.round((covered / wholeRun) * 100)) : 0
  const toGo = splitDistance(remaining)
  const whole = splitDistance(wholeRun)
  const liveSummary = useMemo<RunSummary>(() => ({
    distance: formatDistance(wholeRun),
    distanceKm: (wholeRun / 1000).toFixed(2),
    time: elapsed,
    pace,
    coins: hasCoins ? `${collected}/${coins.length}` : null,
  }), [wholeRun, elapsed, pace, hasCoins, collected, coins.length])
  // A run finished earlier in this tab is shown from what was kept of it.
  const summary = keptRun ?? liveSummary
  const shareData = useMemo(() => ({
    eventName, path, distanceKm: summary.distanceKm, time: summary.time, pace: summary.pace, coins: summary.coins,
  }), [eventName, path, summary])

  // A finished run stays in this browser tab only, so the runner can come back
  // to the share cards. Closing the tab forgets it; it never reaches a server.
  useEffect(() => {
    if (phase !== 'finished' || simulate || keptRun) return
    try {
      window.sessionStorage.setItem(finishedRunKey, JSON.stringify(liveSummary))
    } catch {
      // Storage refused (private browsing): the cards still show until the page is left.
    }
  }, [phase, simulate, keptRun, finishedRunKey, liveSummary])

  /** For an admin: the finish screen as a runner at easy pace would see it, without playing the whole run. */
  const showSampleFinish = () => {
    setKeptRun({
      distance: formatDistance(wholeRun),
      distanceKm: (wholeRun / 1000).toFixed(2),
      time: formatElapsed((wholeRun / 1000) * EASY_PACE_SECONDS_PER_KM * 1000),
      pace: formatPace(EASY_PACE_SECONDS_PER_KM),
      coins: hasCoins ? `${coins.length}/${coins.length}` : null,
    })
    setPhase('finished')
  }

  const runAgain = () => {
    try {
      window.sessionStorage.removeItem(finishedRunKey)
    } catch {
      // Nothing was kept, so there is nothing to forget.
    }
    setKeptRun(null)
    setProgress(null)
    setStartedAt(null)
    setPhase('preview')
    mapRef.current?.fitBounds(boundsOf(path), { padding: 56, pitch: 0, bearing: 0 })
  }

  const dismissCheer = () => {
    if (cheerTimer.current !== null) window.clearTimeout(cheerTimer.current)
    setCheer(null)
    // Closing the banner also stops it being read out.
    window.speechSynthesis?.cancel()
  }
  const ahead = splitDistance(nextTurn ? nextTurn.along - along : total - along)
  const away = splitDistance(progress?.offset ?? 0)
  const toStart = splitDistance(awayFromStart ?? 0)
  const BannerIcon = nextTurn ? TURN_ICONS[nextTurn.kind] : lastLap ? CheckeredFlag : Repeat
  const MuteIcon = muted ? VolumeX : Volume2
  const turnLine = nextTurn ? turnLabel(nextTurn.kind) : lastLap ? 'Straight on to the finish' : `Straight on to the end of lap ${lap}`
  const offRoute = progress?.offRoute === true
  // Before the run begins the card counts down to the start point.
  const waiting = phase !== 'active'
  const floatValue = waiting ? toStart : offRoute ? away : ahead
  const floatLine = phase === 'locating' ? 'Finding you' : waiting ? 'To the start point' : offRoute ? `Off route. Go back ${COMPASS_POINTS[eighth(progress.backBearing)]}` : turnLine
  const floatIcon: FloatIcon = waiting ? 'locate' : offRoute ? 'back' : nextTurn ? nextTurn.kind : lastLap ? 'flag' : 'lap'
  // Rounded so the card is only redrawn when the arrow visibly moves.
  const floatAngle = offRoute ? Math.round(progress.backOnScreen / 15) * 15 : 0
  const floatProgress = waiting || wholeRun <= 0 ? null : Math.round((covered / wholeRun) * 100) / 100
  const floatStats = useMemo<FloatStat[]>(() => (waiting ? [] : [
    { label: 'km', value: liveSummary.distanceKm },
    { label: 'Time', value: liveSummary.time },
    { label: 'Pace', value: liveSummary.pace },
    ...(hasLaps ? [{ label: 'Lap', value: `${lap}/${laps}` }] : []),
    ...(liveSummary.coins ? [{ label: 'Coins', value: liveSummary.coins }] : []),
  ]), [waiting, liveSummary, hasLaps, lap, laps])
  const liveCard = useMemo<FloatCard>(() => ({
    icon: floatIcon, angle: floatAngle, value: floatValue.value, unit: floatValue.unit, line: floatLine,
    progress: floatProgress, stats: floatStats, alert: offRoute && !waiting,
  }), [floatIcon, floatAngle, floatValue.value, floatValue.unit, floatLine, floatProgress, floatStats, offRoute, waiting])
  // What a runner who is in another app sees when they cross the line.
  const doneCard = useMemo<FloatCard>(() => ({
    icon: 'flag', angle: 0, value: summary.distanceKm, unit: 'km', line: 'Route completed. Well done!',
    progress: 1, alert: false, done: true,
    stats: [
      { label: 'Time', value: summary.time },
      { label: 'Pace', value: summary.pace },
      ...(summary.coins ? [{ label: 'Coins', value: summary.coins }] : []),
    ],
  }), [summary])
  const floatCard = phase === 'finished' ? doneCard : liveCard
  const signal = gpsSignal(accuracy)

  return (
    <div className='fixed inset-0 z-60 flex h-dvh flex-col bg-stride-purple-primary text-white'>
      <header className='flex items-center gap-2 border-b border-white/10 px-3 py-2'>
        {onClose ? (
          <button type='button' onClick={onClose} aria-label='Close the preview' className={HEADER_BUTTON}>
            <ArrowLeft size={20} aria-hidden='true' />
          </button>
        ) : (
          <Link href={eventHref} aria-label={backLabel} className={HEADER_BUTTON}>
            <ArrowLeft size={20} aria-hidden='true' />
          </Link>
        )}
        <div className='min-w-0 flex-1'>
          <p className='text-[11px] text-white/50'>{onClose ? 'Preview: what runners see' : 'Run route'}</p>
          <h1 className='font-figtree line-clamp-1 text-sm font-semibold'>{eventName}</h1>
        </div>
        {tracking && (
          <p
            role='status'
            aria-label={`GPS signal: ${signal.label}`}
            className='flex shrink-0 items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 py-1.5'
          >
            <signal.icon size={18} className={signal.tone} aria-hidden='true' />
            <span className='leading-none'>
              <span className='block text-[10px] font-medium text-white/50'>GPS</span>
              <span className={clsx('block font-mono text-xs font-bold tabular-nums', signal.tone)}>
                {accuracy === null ? signal.label : `±${Math.round(accuracy)} m`}
              </span>
            </span>
          </p>
        )}
        {(tracking || phase === 'finished') && <RunFloat card={floatCard} className={HEADER_BUTTON} ended={phase === 'finished'} />}
        <button
          type='button'
          onClick={toggleMute}
          aria-pressed={muted}
          aria-label={muted ? 'Turn voice directions on' : 'Turn voice directions off'}
          className={HEADER_BUTTON}
        >
          <MuteIcon size={20} aria-hidden='true' />
        </button>
      </header>

      {phase === 'approach' && (
        <div role='status' aria-live='polite' className={clsx('flex items-center gap-3.5 bg-white px-4 py-3 text-copy-black', DROP)}>
          <span className='flex size-14 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white'>
            <Flag size={30} strokeWidth={2.5} aria-hidden='true' />
          </span>
          <div className='min-w-0 flex-1'>
            <p className='font-mono text-4xl font-bold leading-none tracking-tight tabular-nums'>
              {toStart.value}
              <span className='ml-1 text-lg font-semibold'>{toStart.unit} away</span>
            </p>
            <p className='mt-1 line-clamp-2 text-base font-semibold leading-tight'>
              You&apos;re not near the start. Go to the green start point to begin
            </p>
          </div>
        </div>
      )}

      {phase === 'active' && (
        <div
          role='status'
          aria-live='polite'
          className={clsx(
            'flex items-center gap-3.5 border-b border-copy-black/15 px-4 py-3',
            DROP,
            progress?.offRoute ? 'bg-red-600 text-white' : 'bg-stride-yellow-accent text-copy-black',
          )}
        >
          <span className={clsx('flex size-14 shrink-0 items-center justify-center rounded-xl', progress?.offRoute ? 'bg-white/15' : 'bg-copy-black/10')}>
            {progress?.offRoute
              ? <ArrowUp size={34} strokeWidth={2.5} className={clsx('transition-transform', ARROW_TURNS[eighth(progress.backOnScreen)])} aria-hidden='true' />
              : <BannerIcon size={34} strokeWidth={2.5} aria-hidden='true' />}
          </span>
          <div className='min-w-0 flex-1'>
            <p className='font-mono text-4xl font-bold leading-none tracking-tight tabular-nums'>
              {progress?.offRoute ? away.value : ahead.value}
              <span className='ml-1 text-lg font-semibold'>{progress?.offRoute ? away.unit : ahead.unit}</span>
            </p>
            <p className='mt-1 line-clamp-2 text-base font-semibold leading-tight'>
              {progress?.offRoute
                ? `Off the route. Go back ${COMPASS_POINTS[eighth(progress.backBearing)]} to the red marker`
                : turnLine}
            </p>
          </div>
        </div>
      )}

      <div className='relative min-h-0 flex-1'>
      <div className='absolute inset-0'>
        <div ref={container} className='size-full' role='application' aria-label='Map of the run route' />
        {/* Sits below where the black banners drop in, so the two never overlap. */}
        {tracking && (
          <div className='absolute left-3 top-24 flex w-16 flex-col items-center gap-1'>
            <div role='img' aria-label='Compass. N marks north on the map.' className='size-16 rounded-full border border-white/20 bg-copy-black/75 shadow-lg backdrop-blur-sm'>
              <div className='relative size-full text-[11px] font-bold leading-none text-white/60 transition-[rotate] duration-300 [rotate:calc(var(--map-bearing,0)*-1deg)]'>
                <span className='absolute left-1/2 top-1 -translate-x-1/2 text-sm text-red-400'>N</span>
                <span className='absolute right-1.5 top-1/2 -translate-y-1/2'>E</span>
                <span className='absolute bottom-1 left-1/2 -translate-x-1/2'>S</span>
                <span className='absolute left-1.5 top-1/2 -translate-y-1/2'>W</span>
                <ArrowUp size={20} strokeWidth={3} className='absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-red-400' aria-hidden='true' />
              </div>
            </div>
            {/* The way the runner is facing; empty until the phone's compass reports. */}
            <span ref={headingLabel} aria-label='Your heading' className='rounded-md bg-copy-black/75 px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums text-white backdrop-blur-sm empty:hidden' />
          </div>
        )}
        {phase === 'active' && !following && (
          <button
            type='button'
            onClick={recenter}
            className='absolute right-3 top-3 inline-flex min-h-11 items-center gap-2 rounded-md bg-stride-purple-primary px-4 text-sm font-semibold text-white shadow-lg'
          >
            <LocateFixed size={16} aria-hidden='true' />Recenter
          </button>
        )}
      </div>

      {paused && tracking && (
        <div className='absolute inset-0 z-20 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center'>
          <div role='alertdialog' aria-modal='true' aria-labelledby='nav-paused-title' aria-describedby='nav-paused-text' className={clsx('w-full max-w-sm rounded-lg border border-white/15 bg-stride-purple-primary p-5 shadow-2xl', RISE)}>
            <h2 id='nav-paused-title' className='flex items-center gap-2 font-figtree text-lg font-bold'>
              <Pause size={18} className='shrink-0 text-stride-yellow-accent' aria-hidden='true' />Navigation paused
            </h2>
            <p id='nav-paused-text' className='mt-1.5 text-sm text-white/70'>
              You had not moved for 10 minutes, so we paused to save your battery. Your run so far is kept.
            </p>
            <button type='button' onClick={resume} autoFocus className='mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-stride-yellow-accent text-base font-bold text-copy-black transition-colors hover:bg-stride-yellow-accent/90'>
              <Play size={18} aria-hidden='true' />Resume navigation
            </button>
            <button type='button' onClick={stop} className={DONE_BUTTON}>Stop navigation</button>
          </div>
        </div>
      )}

      {cheer && (
        <div role='status' className={clsx('absolute inset-x-3 top-3 z-10 flex items-center gap-3 rounded-md bg-copy-black py-1.5 pl-3 pr-2 shadow-lg', DROP)}>
          <Image src={`${DUCKY_BASE}/ducky-${cheer.ducky}.webp`} alt='' width={48} height={48} className='size-12 shrink-0 object-contain' />
          <p className='font-mono text-3xl font-black leading-none tabular-nums text-stride-yellow-accent'>{cheer.figure}</p>
          <p className='min-w-0 flex-1 text-sm font-semibold leading-snug text-white line-clamp-2'>{cheer.line}</p>
          <button
            type='button'
            onClick={dismissCheer}
            aria-label='Close this message and stop it being read out'
            className='-mr-1.5 flex size-11 shrink-0 items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white'
          >
            <X size={20} aria-hidden='true' />
          </button>
        </div>
      )}

      {/* A card docked over the bottom of the map, which fills the screen behind it. */}
      <div
        ref={panel}
        className={clsx(
          'absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 max-h-[85%] overflow-y-auto rounded-md px-3.5 py-2.5 shadow-2xl transition-colors duration-500',
          // While running, the panel is the run's numbers at a size readable mid-stride.
          tracking ? 'bg-stride-yellow-accent text-copy-black' : 'border border-white/15 bg-stride-purple-primary',
        )}
      >
        {error && <p role='alert' className='mb-3 rounded-md border border-red-300/40 bg-red-500/15 px-3 py-2 text-sm text-red-100'>{error}</p>}
        {/* Re-keyed when navigation starts, stops or finishes, so the panel settles in afresh. */}
        <div key={tracking ? 'tracking' : phase} className={RISE}>

        {phase === 'finished' && (
          <>
            <div className='mb-3 flex items-center gap-3'>
              <span className='flex size-11 shrink-0 items-center justify-center rounded-xl bg-stride-yellow-accent text-copy-black'>
                <CheckeredFlag size={24} />
              </span>
              <div className='min-w-0'>
                <p className='font-figtree text-lg font-bold leading-tight'>Route complete</p>
                <p className='font-mono text-xs text-white/65 line-clamp-1'>
                  {summary.distance} · {summary.time} · {summary.pace} /km{summary.coins ? ` · ${summary.coins} coins` : ''}
                </p>
              </div>
            </div>
            <RunShare data={shareData} posterUrl={posterUrl} />
            {onClose ? (
              <button type='button' onClick={onClose} className={DONE_BUTTON}>Done</button>
            ) : (
              <div className='flex gap-2'>
                <button type='button' onClick={runAgain} className={DONE_BUTTON}>
                  <RotateCcw size={15} aria-hidden='true' />Run it again
                </button>
                <Link href={eventHref} className={DONE_BUTTON}>Done</Link>
              </div>
            )}
            {!onClose && <p className='text-center text-[11px] text-white/45'>Kept on this phone until you close this tab.</p>}
          </>
        )}

        {tracking && (
          <>
            <div className='text-center'>
              <p className='font-mono text-5xl font-black leading-none tracking-tighter tabular-nums'>
                <NumberFlow value={Math.floor(covered / 10) / 100} format={TWO_DECIMALS} />
              </p>
              <p className='mt-0.5 text-[11px] font-black uppercase tracking-[0.2em]'>Kilometres</p>
            </div>
            <progress
              value={percent}
              max={100}
              aria-label='Share of the route covered'
              className='mx-auto mt-2 block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-copy-black/15 [&::-moz-progress-bar]:bg-copy-black [&::-webkit-progress-bar]:bg-copy-black/15 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-copy-black'
            />
            <p className='mt-1 flex items-center justify-center gap-2 text-center font-mono text-[11px] font-bold tabular-nums'>
              {hasLaps && <span className='rounded bg-copy-black px-1.5 py-0.5 text-stride-yellow-accent'>LAP {lap}/{laps}</span>}
              {percent}% of {whole.value} {whole.unit}
            </p>
            <div className={clsx('mt-2 grid gap-2', hasCoins ? 'grid-cols-4' : 'grid-cols-3')}>
              <BigStat icon={Gauge} label='Pace /km'><RollingClock seconds={paceSeconds} /></BigStat>
              <BigStat icon={Route} label={`${toGo.unit} to go`}>
                {remaining < 1000
                  ? <NumberFlow value={Math.round(remaining / 10) * 10} />
                  : <NumberFlow value={Math.round(remaining / 100) / 10} format={ONE_DECIMAL} />}
              </BigStat>
              <BigStat icon={Timer} label='Time'><RollingClock seconds={elapsedMs / 1000} /></BigStat>
              {hasCoins && <BigStat icon={Coins} label='Coins'><NumberFlow value={collected} /></BigStat>}
            </div>
            <button
              type='button'
              onClick={stop}
              className='mt-2.5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-copy-black text-sm font-semibold text-white transition-transform active:scale-[0.99]'
            >
              <Square size={15} fill='currentColor' aria-hidden='true' />
              {phase === 'locating' ? 'Finding you. Tap to cancel' : 'Stop navigation'}
            </button>
          </>
        )}

        {phase === 'permissions' && (
          <RunPermissions
            location={locationAccess}
            onLocationChange={setLocationAccess}
            onContinue={begin}
            onCancel={() => setPhase('preview')}
          />
        )}

        {phase === 'preview' && (
          <>
            <Tiles>
              <Tile icon={Route} label='Distance' value={whole.value} unit={whole.unit} />
              <Tile icon={CornerUpRight} label='Turns' value={String(turns.length)} />
              <Tile icon={Timer} label='Easy pace' value={String(Math.round((wholeRun / 1000) * EASY_PACE_SECONDS_PER_KM / 60))} unit='min' />
            </Tiles>
            <button
              type='button'
              onClick={start}
              className='mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-stride-yellow-accent text-base font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90'
            >
              <Navigation size={18} aria-hidden='true' />{simulate ? 'Play a test run' : 'Start navigation'}
            </button>
            {simulate && (
              <button
                type='button'
                onClick={showSampleFinish}
                className='mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-white/20 text-sm font-semibold text-white transition-colors hover:bg-white/8'
              >
                <CheckeredFlag size={16} aria-hidden='true' />See a sample finish screen
              </button>
            )}
            {hasCoins && (
              <p className='mt-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-200'>
                <Coins size={14} aria-hidden='true' />{coins.length} coins to collect along the way
              </p>
            )}
            <p className='mt-2 text-center text-xs text-white/50'>
              {simulate
                ? 'A pretend runner follows the route at about four times running pace.'
                : 'Keep this page open and your phone in hand. Your location stays on this phone.'}
            </p>
          </>
        )}
        </div>
      </div>
      </div>
    </div>
  )
}
