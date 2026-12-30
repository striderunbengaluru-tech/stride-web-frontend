import type { ReactNode } from 'react'

/**
 * The word "Select" is always set in the script face. Script letters are small
 * for their point size, so the word is scaled up; `leading-[0]` stops that from
 * pushing its line apart.
 */
export const SELECT_SCRIPT = 'font-corinthia text-[1.5em] leading-[0]'

const SELECT_WORD = /(\bSelect\b)/

/** Returns `text` with every whole word "Select" wrapped in the script face. */
export function withSelectScript(text: string): ReactNode {
  return text.split(SELECT_WORD).map((part, i) =>
    part === 'Select' ? (
      <span key={i} className={SELECT_SCRIPT}>
        Select
      </span>
    ) : (
      part
    ),
  )
}
