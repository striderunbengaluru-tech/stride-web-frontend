import localFont from 'next/font/local'

// Slay's own display face. Loaded only by the routes that import this module
// (/join-slay, Slay-branded event pages, the admin event preview), so no other
// page downloads it. Self-hosted like the root layout's fonts, so the build
// never depends on Google Fonts answering.
export const anton = localFont({
  variable: '--font-anton',
  src: './fonts/anton-latin.woff2',
  weight: '400',
  display: 'swap',
})
