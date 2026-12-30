import localFont from 'next/font/local'

/**
 * Corinthia, the script face for the word "Select". Loaded here and not in the
 * root layout, so only this route downloads it. The weight is declared as a
 * range so no browser fakes a bolder cut inside a bold heading.
 */
export const corinthia = localFont({
  variable: '--font-corinthia',
  src: '../fonts/corinthia-bold.ttf',
  weight: '100 900',
  display: 'swap',
})
