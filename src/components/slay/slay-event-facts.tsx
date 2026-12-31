import { ArrowUpRight, Coffee, MapPin, Route } from 'lucide-react'

type Props = {
  distanceKm: number | null
  difficulty: string | null
  /** Short month and day of month, IST. The calendar tile's two lines. */
  month: string | null
  day: string | null
  dateLong: string | null
  startTime: string | null
  endTime: string | null
  location: string | null
  locationUrl: string | null
  postRunLocation: string | null
  postRunLocationUrl: string | null
  routeUrl: string | null
}

const TILE = 'flex size-12 shrink-0 items-center justify-center rounded-xl'
/** Lime, pink and white in turn, so all three brand colours show in the list. */
const LIME_TILE = `${TILE} bg-slay-lime text-copy-black`
const PINK_TILE = `${TILE} bg-slay-pink text-copy-black`
const WHITE_TILE = `${TILE} bg-copy-white text-copy-black`
const CHIP = 'inline-flex items-center rounded-md px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-copy-black'

/** A wall-calendar page: coloured month strip, big day. */
function CalendarTile({ month, day }: { month: string; day: string }) {
  return (
    <div className={`${TILE} flex-col overflow-hidden bg-copy-white`} aria-hidden='true'>
      <span className='w-full bg-slay-pink py-0.5 text-center text-[9px] font-bold uppercase leading-tight tracking-wide text-copy-black'>
        {month}
      </span>
      <span className='flex flex-1 items-center text-xl font-bold leading-none text-copy-black tabular-nums'>{day}</span>
    </div>
  )
}

type RowProps = {
  tile: React.ReactNode
  title: string
  /** What the row is, in plain words. It does the job a label would. */
  note?: string | null
  href?: string | null
}

function Row({ tile, title, note, href }: RowProps) {
  const body = (
    <>
      {tile}
      <span className='min-w-0 flex-1'>
        <span className='block text-base font-semibold leading-snug text-copy-white line-clamp-2'>{title}</span>
        {note && <span className='mt-0.5 block text-sm text-copy-white'>{note}</span>}
      </span>
      {href && (
        <ArrowUpRight size={18} className='shrink-0 text-copy-white/40 transition-colors group-hover:text-slay-lime' aria-hidden='true' />
      )}
    </>
  )
  const layout = 'flex min-h-11 items-center gap-4 py-4'

  return href ? (
    <a
      href={href}
      target='_blank'
      rel='noopener noreferrer'
      className={`group ${layout} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slay-lime`}
    >
      {body}
    </a>
  ) : (
    <div className={layout}>{body}</div>
  )
}

/**
 * The facts of a Slay event: when, where, the post-run spot, the route. Same
 * data and order as the Stride page's cards, as plain rows led by a tile — the
 * date gets a calendar page, the rest an icon.
 */
export function SlayEventFacts({
  distanceKm, difficulty, month, day, dateLong, startTime, endTime,
  location, locationUrl, postRunLocation, postRunLocationUrl, routeUrl,
}: Props) {
  const time = startTime && endTime ? `${startTime} to ${endTime}` : startTime ? `Starts ${startTime}` : null
  const postRunTitle = postRunLocation || (postRunLocationUrl ? 'Where we gather after the run' : null)

  return (
    <div className='mt-5'>
      {(distanceKm || difficulty) && (
        <div className='flex flex-wrap gap-2'>
          {distanceKm && <span className={`${CHIP} bg-slay-lime`}>{distanceKm} km</span>}
          {difficulty && <span className={`${CHIP} bg-slay-pink`}>{difficulty}</span>}
        </div>
      )}

      <div className='mt-6 divide-y divide-copy-white/10 border-y border-copy-white/10'>
        {dateLong && month && day && (
          <Row tile={<CalendarTile month={month} day={day} />} title={dateLong} note={time} />
        )}
        {location && (
          <Row
            tile={<span className={LIME_TILE}><MapPin size={20} aria-hidden='true' /></span>}
            title={location}
            note='Meeting point'
            href={locationUrl}
          />
        )}
        {postRunTitle && (
          <Row
            tile={<span className={PINK_TILE}><Coffee size={20} aria-hidden='true' /></span>}
            title={postRunTitle}
            note='After the run'
            href={postRunLocationUrl}
          />
        )}
        {routeUrl && (
          <Row
            tile={<span className={WHITE_TILE}><Route size={20} aria-hidden='true' /></span>}
            title='Run route'
            note='See the map before you come'
            href={routeUrl}
          />
        )}
      </div>
    </div>
  )
}
