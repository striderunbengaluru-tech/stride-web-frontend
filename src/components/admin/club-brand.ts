import { SLAY_LOGOS } from '@/content/slay-photos'
import type { Club } from '@/lib/admin/club-dashboard'

type Logo = { src: string; width: number; height: number }

const STRIDE_WORDMARK: Logo = { src: '/assets/images/stride-logo-color-transparent.webp', width: 339, height: 128 }

/**
 * How each club is named and marked in the admin portal: the sidebar entry and
 * the dashboard header read from here, so the two can never show different logos.
 */
export const CLUB_BRAND: Record<Club, { name: string; href: string; scope: string; wordmark: Logo; mark: Logo }> = {
  stride: {
    name: 'Stride',
    href: '/admin',
    scope: 'Stride Run Club events only',
    wordmark: STRIDE_WORDMARK,
    mark: STRIDE_WORDMARK,
  },
  slay: {
    name: 'Slay',
    href: '/admin/slay-dashboard',
    scope: 'Slay Run Club events only',
    wordmark: SLAY_LOGOS.wordmarkLime,
    mark: SLAY_LOGOS.boltLime,
  },
}
