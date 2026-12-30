import clsx from 'clsx'

/**
 * The ground of a Slay event page: rose gradient, pink swirls, a lime glow and grain, all
 * drawn in slay.css. `pinned` keeps it in the viewport while the page scrolls
 * (the public pages); without it the backdrop fills its positioned parent (the
 * admin preview, which scrolls inside its own frame).
 */
export function SlayBackdrop({ pinned = false }: { pinned?: boolean }) {
  return (
    <div
      className={clsx('slay-backdrop pointer-events-none', pinned ? 'slay-backdrop-pinned' : 'absolute inset-0')}
      aria-hidden='true'
    >
      <span className='slay-swirl slay-swirl-a' />
      <span className='slay-swirl slay-swirl-b' />
      <span className='slay-glow-lime' />
      <span className='slay-grain' />
    </div>
  )
}
