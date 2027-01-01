const COLUMNS = [5, 8.5, 12, 15.5]
const ROWS = [4, 7.5, 11]
const SQUARE = 3.5

/** A chequered finish flag, drawn in the current text colour to sit beside the line icons. */
export function CheckeredFlag({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox='0 0 24 24' width={size} height={size} fill='none' stroke='currentColor' strokeWidth={2} strokeLinecap='round' strokeLinejoin='round' className={className} aria-hidden='true'>
      <path d='M5 21V4' />
      <rect x={5} y={4} width={14} height={10.5} strokeWidth={1.5} />
      <g fill='currentColor' stroke='none'>
        {ROWS.flatMap((y, row) => COLUMNS.map((x, column) => (
          (row + column) % 2 === 0 ? <rect key={`${row}:${column}`} x={x} y={y} width={SQUARE} height={SQUARE} /> : null
        )))}
      </g>
    </svg>
  )
}
