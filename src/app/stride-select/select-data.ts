/**
 * Stride Select, the loyalty programme. One source for the page and its
 * markdown twin, so the two can never state different terms.
 */

export const SELECT_INTRO =
  'Stride Select is a small circle inside Stride Run Club. It is for the members who run with us regularly, and it exists to give them more reasons to keep coming back.'

export type SelectPrivilege = { title: string; body: string }

export const SELECT_PRIVILEGES: SelectPrivilege[] = [
  {
    title: 'Priority access',
    body: 'Every event opens to Stride Select first. The rest of the community gets it later.',
  },
  {
    title: '5% off every event',
    body: 'The discount is applied automatically on all Stride events.',
  },
  {
    title: 'Lead opportunities',
    body: 'Chances to lead with Stride come up every now and then, and they come to Select members.',
  },
  {
    title: 'Creator opportunities',
    body: 'Creator opportunities with Stride come up every now and then, and they come to Select members.',
  },
  {
    title: 'Select-only socials',
    body: 'Social gatherings open to Stride Select members and nobody else.',
  },
  {
    title: 'The Select tee',
    body: 'An exclusive Stride Select tee, yours once you have been a member for three months.',
  },
]

export const SELECT_MIN_RUNS_PER_MONTH = 2
export const SELECT_TEE_MONTHS = 3

export type SelectTerm = { id: 'runs' | 'suspension'; title: string; body: string }

export const SELECT_TERMS: SelectTerm[] = [
  {
    id: 'runs',
    title: 'Two runs a month',
    body: 'To keep your membership, come to at least two Stride Run Club runs every month.',
  },
  {
    id: 'suspension',
    title: 'A suspension is final',
    body: 'If your membership is suspended once, you cannot apply to Stride Select again.',
  },
]

const PHOTOS =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets'

export type SelectMoment = {
  title: string
  body: string
  photo: { src: string; alt: string; width: number; height: number }
}

/** Photos from Stride runs, each paired with one fact about the programme. */
export const SELECT_MOMENTS: SelectMoment[] = [
  {
    title: 'It starts with showing up.',
    body: 'Stride Select is for the members who run with us regularly.',
    photo: {
      src: `${PHOTOS}/hero-22.webp`,
      alt: 'Two Stride runners sprinting down a lane beside a stone wall',
      width: 1920,
      height: 2880,
    },
  },
  {
    title: 'First in line.',
    body: 'Every event opens to Stride Select before it opens to the rest of the community.',
    photo: {
      src: `${PHOTOS}/hero-24.webp`,
      alt: 'Stride runners on an indoor track at night',
      width: 1920,
      height: 1280,
    },
  },
  {
    title: 'Two runs a month.',
    body: 'Come to at least two Stride Run Club runs every month and your place is kept.',
    photo: {
      src: `${PHOTOS}/hero-29.webp`,
      alt: 'Two women running side by side on a tree-lined path',
      width: 1920,
      height: 1280,
    },
  },
  {
    title: 'A room of regulars.',
    body: 'Social gatherings open to Stride Select members and nobody else.',
    photo: {
      src: `${PHOTOS}/hero-32.webp`,
      alt: 'A crowd of Stride members in black tees cheering at the camera',
      width: 1920,
      height: 1280,
    },
  },
  {
    title: 'Earned, and kept.',
    body: 'An exclusive Stride Select tee is yours after three months as a member.',
    photo: {
      src: `${PHOTOS}/hero-42.webp`,
      alt: 'Stride members with their arms raised at an outdoor warm-up',
      width: 1920,
      height: 1280,
    },
  },
]
