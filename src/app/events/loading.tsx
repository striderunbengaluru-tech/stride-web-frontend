// Segment-level skeleton — paints instantly on navigation while the events
// page streams in, so link taps never feel dead. It mirrors the real page from
// the top down (header, Up Next banner, tabs, first row of cards) and stops
// there: the visitor lands on the top of the page, and the content that
// replaces it occupies the same space instead of pushing the view around.
export default function EventsLoading() {
  return (
    <main className='relative min-h-screen bg-stride-purple-primary overflow-hidden' aria-busy='true'>
      <section className='relative z-10 max-w-6xl mx-auto px-6 pt-32 pb-24'>
        <p className='sr-only' role='status'>Loading events</p>

        {/* Page header: eyebrow, title, one line of copy */}
        <div className='mb-10 sm:mb-14'>
          <div className='h-3 w-40 rounded bg-white/8 animate-pulse' />
          <div className='mt-4 h-12 sm:h-16 lg:h-[4.5rem] w-56 sm:w-72 rounded-lg bg-white/8 animate-pulse' />
          <div className='mt-5 h-6 w-full max-w-xl rounded bg-white/5 animate-pulse' />
        </div>

        {/* Up Next banner */}
        <div className='mb-14 h-72 sm:h-80 rounded-md border border-white/10 bg-white/5 animate-pulse' />

        {/* "All events" heading and filter tabs */}
        <div className='h-6 w-32 rounded bg-white/8 animate-pulse mb-6' />
        <div className='h-12 w-72 max-w-full rounded-2xl bg-white/5 animate-pulse mb-10' />

        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10'>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className='rounded-md border border-white/10 overflow-hidden'>
              <div className='aspect-3/4 bg-white/5 animate-pulse' />
              <div className='p-4 space-y-2.5'>
                <div className='h-4 w-28 rounded bg-white/8 animate-pulse' />
                <div className='h-6 w-3/4 rounded bg-white/8 animate-pulse' />
                <div className='h-4 w-1/2 rounded bg-white/5 animate-pulse' />
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
