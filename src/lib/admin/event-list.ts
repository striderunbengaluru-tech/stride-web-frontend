// The admin Events list is filtered and paged in two places: the browser, so
// typing in the search box narrows the list at once, and the server, which
// loads participants only for the events on the page being looked at. Both
// read these rules, so the two can never disagree about which events those are.

import { z } from 'zod'

export const ADMIN_EVENTS_PAGE_SIZE = 10

export const EVENT_STATUS_FILTERS = ['ALL', 'PUBLISHED', 'DRAFT', 'CANCELLED'] as const
export type EventStatusFilter = (typeof EVENT_STATUS_FILTERS)[number]

export const EVENT_CLUB_FILTERS = ['ALL', 'STRIDE', 'SLAY'] as const
export type EventClubFilter = (typeof EVENT_CLUB_FILTERS)[number]

export type EventListQuery = {
  q: string
  status: EventStatusFilter
  club: EventClubFilter
  /** 1-based. */
  page: number
}

export const DEFAULT_EVENT_LIST_QUERY: EventListQuery = { q: '', status: 'ALL', club: 'ALL', page: 1 }

const MAX_SEARCH_LENGTH = 100

/** One search param as a single string; a repeated param keeps its first value. */
const single = z.preprocess(v => (Array.isArray(v) ? v[0] : v), z.string().optional())

const querySchema = z.object({
  q: single.transform(v => (v ?? '').slice(0, MAX_SEARCH_LENGTH)),
  status: single.pipe(z.enum(EVENT_STATUS_FILTERS).catch('ALL')),
  club: single.pipe(z.enum(EVENT_CLUB_FILTERS).catch('ALL')),
  page: single.transform(v => {
    const page = Number(v)
    return Number.isInteger(page) && page >= 1 ? page : 1
  }),
})

/** Reads the list state out of the URL. Anything malformed falls back to its default. */
export function parseEventListQuery(params: Record<string, string | string[] | undefined>): EventListQuery {
  const parsed = querySchema.safeParse(params)
  return parsed.success ? parsed.data : DEFAULT_EVENT_LIST_QUERY
}

/** The URL query for a list state, leaving defaults out so a plain list has a plain URL. */
export function eventListQueryString(query: EventListQuery): string {
  const params = new URLSearchParams()
  if (query.q.trim()) params.set('q', query.q.trim())
  if (query.status !== 'ALL') params.set('status', query.status)
  if (query.club !== 'ALL') params.set('club', query.club)
  if (query.page > 1) params.set('page', String(query.page))
  const text = params.toString()
  return text ? `?${text}` : ''
}

type FilterableEvent = {
  name: string
  slug: string
  location: string | null
  status: string
  slay: boolean
}

export function filterByClub<T extends FilterableEvent>(events: readonly T[], club: EventClubFilter): T[] {
  return club === 'ALL' ? [...events] : events.filter(e => e.slay === (club === 'SLAY'))
}

/** Club, then status, then search — in the order the toolbar reads. */
export function filterEventList<T extends FilterableEvent>(events: readonly T[], query: Pick<EventListQuery, 'q' | 'status' | 'club'>): T[] {
  let result = filterByClub(events, query.club)
  if (query.status !== 'ALL') result = result.filter(e => e.status === query.status)
  const q = query.q.trim().toLowerCase()
  if (q) {
    result = result.filter(e =>
      e.name.toLowerCase().includes(q) ||
      e.slug.toLowerCase().includes(q) ||
      (e.location ?? '').toLowerCase().includes(q)
    )
  }
  return result
}

export type PageSlice<T> = { items: T[]; page: number; totalPages: number; start: number }

/** One page of a list. A page past the end is clamped to the last real one. */
export function pageOf<T>(items: readonly T[], page: number, pageSize: number): PageSlice<T> {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const current = Math.min(Math.max(page, 1), totalPages)
  const start = (current - 1) * pageSize
  return { items: items.slice(start, start + pageSize), page: current, totalPages, start }
}
