'use client'

import { useRef, useState } from 'react'
import { Loader2, MapPin, Search, X } from 'lucide-react'
import { z } from 'zod'
import { DEFAULT_CENTER } from '@/components/maps/map-config'
import type { LngLat } from '@/lib/route/geo'

// Photon: the free OpenStreetMap place search run by Komoot, built for
// search-as-you-type. It is sent only the text typed here, plus the city
// centre so nearby places rank first. Used by staff in the route editor, a few
// searches per route, which is within its fair-use terms.
const SEARCH_URL = 'https://photon.komoot.io/api/'
const MIN_QUERY = 3
const MAX_RESULTS = 5
/** Wait for a pause in typing, so one search goes out per word rather than per letter. */
const TYPING_PAUSE_MS = 350
const SEARCH_TIMEOUT_MS = 6000

const responseSchema = z.object({
  features: z.array(z.object({
    geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
    properties: z.object({
      name: z.string().optional(),
      street: z.string().optional(),
      district: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
    }),
  })),
})

type Place = { id: string; title: string; detail: string; at: LngLat }

async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({
    q: query,
    limit: String(MAX_RESULTS),
    lang: 'en',
    lon: String(DEFAULT_CENTER[0]),
    lat: String(DEFAULT_CENTER[1]),
  })
  const response = await fetch(`${SEARCH_URL}?${params}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(SEARCH_TIMEOUT_MS)]),
  })
  if (!response.ok) throw new Error(`Search answered ${response.status}`)
  const parsed = responseSchema.parse(await response.json())
  return parsed.features.flatMap((feature, index) => {
    const { name, street, district, city, state } = feature.properties
    const title = name ?? street
    if (!title) return []
    const detail = [name ? street : undefined, district, city, state].filter(Boolean).join(', ')
    return [{ id: `${index}:${feature.geometry.coordinates.join(',')}`, title, detail, at: feature.geometry.coordinates }]
  })
}

type Status = 'idle' | 'searching' | 'done' | 'failed'

/** A search box that finds a place by name and hands back where it is. */
export function PlaceSearch({ onPick }: { onPick: (at: LngLat, name: string) => void }) {
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [status, setStatus] = useState<Status>('idle')
  const timer = useRef<number | null>(null)
  const inFlight = useRef<AbortController | null>(null)

  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    inFlight.current?.abort()
  }

  const run = async (text: string) => {
    const controller = new AbortController()
    inFlight.current = controller
    setStatus('searching')
    try {
      const found = await searchPlaces(text, controller.signal)
      if (controller.signal.aborted) return
      setPlaces(found)
      setStatus('done')
    } catch {
      // A newer search replaced this one: its result is the one that counts.
      if (controller.signal.aborted) return
      setPlaces([])
      setStatus('failed')
    }
  }

  const onChange = (text: string) => {
    setQuery(text)
    cancel()
    const trimmed = text.trim()
    if (trimmed.length < MIN_QUERY) {
      setPlaces([])
      setStatus('idle')
      return
    }
    timer.current = window.setTimeout(() => void run(trimmed), TYPING_PAUSE_MS)
  }

  const pick = (place: Place) => {
    cancel()
    setQuery(place.title)
    setPlaces([])
    setStatus('idle')
    onPick(place.at, place.title)
  }

  const clear = () => {
    cancel()
    setQuery('')
    setPlaces([])
    setStatus('idle')
  }

  return (
    <div className='relative'>
      <form
        role='search'
        onSubmit={event => {
          event.preventDefault()
          if (places[0]) pick(places[0])
        }}
      >
        <label htmlFor='place-search' className='sr-only'>Search for a place on the map</label>
        <Search size={16} className='pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45' aria-hidden='true' />
        <input
          id='place-search'
          type='search'
          autoComplete='off'
          value={query}
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape') clear() }}
          placeholder='Search a place, e.g. Cubbon Park'
          className='min-h-11 w-full rounded-lg border border-white/10 bg-white/3 pl-10 pr-11 text-sm text-white placeholder:text-white/40 focus:border-stride-yellow-accent focus:outline-none [&::-webkit-search-cancel-button]:hidden'
        />
        {status === 'searching' ? (
          <Loader2 size={16} className='absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-white/50' aria-hidden='true' />
        ) : query && (
          <button
            type='button'
            onClick={clear}
            aria-label='Clear the search'
            className='absolute right-0 top-0 inline-flex size-11 items-center justify-center text-white/50 transition-colors hover:text-white'
          >
            <X size={16} aria-hidden='true' />
          </button>
        )}
      </form>

      {(places.length > 0 || status === 'done' || status === 'failed') && (
        <div className='absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-white/15 bg-stride-purple-primary/95 shadow-lg backdrop-blur-xl'>
          {places.length > 0 ? (
            <ul>
              {places.map(place => (
                <li key={place.id} className='border-b border-white/10 last:border-b-0'>
                  <button
                    type='button'
                    onClick={() => pick(place)}
                    className='flex min-h-11 w-full items-center gap-3 px-3.5 py-2 text-left transition-colors hover:bg-white/8'
                  >
                    <MapPin size={16} className='shrink-0 text-stride-yellow-accent' aria-hidden='true' />
                    <span className='min-w-0'>
                      <span className='line-clamp-1 text-sm font-semibold text-white'>{place.title}</span>
                      {place.detail && <span className='line-clamp-1 text-xs text-white/50'>{place.detail}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p role='status' className='px-3.5 py-3 text-sm text-white/60'>
              {status === 'failed' ? 'Search isn’t responding. Move the map by hand, or try again.' : 'No place found. Try a nearby landmark or area name.'}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
