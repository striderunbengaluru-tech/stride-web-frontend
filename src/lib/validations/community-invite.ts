import { z } from 'zod'
import { PHONE_DIGITS, PHONE_PATTERN } from '@/lib/utils/phone'

export const COMMUNITY_NAME_MAX = 80
/** "In more than 20 words" — so 21 is the floor. */
export const COMMUNITY_GOAL_MIN_WORDS = 21
export const COMMUNITY_GOAL_MAX = 1000

// Instagram's own rule: 1–30 letters, digits, periods and underscores.
const INSTAGRAM_HANDLE = /^[A-Za-z0-9._]{1,30}$/

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

export const communityApplicationSchema = z.object({
  fullName: z.string().trim()
    .min(2, 'Please enter your full name')
    .max(COMMUNITY_NAME_MAX, `Keep your name under ${COMMUNITY_NAME_MAX} characters`),
  // Lower-cased so the one-application-per-email index matches regardless of case.
  email: z.string().trim().toLowerCase()
    .pipe(z.email('Enter a valid email address').max(254, 'Enter a valid email address')),
  contactNumber: z.string().trim()
    .regex(PHONE_PATTERN, `Enter your ${PHONE_DIGITS}-digit contact number (digits only)`),
  // Stored without the '@' so the same person can't apply as both `@x` and `x`.
  instagram: z.string().trim()
    .transform((handle) => handle.replace(/^@/, ''))
    .pipe(z.string().regex(INSTAGRAM_HANDLE, 'Enter a valid Instagram handle, like @stride_runclub_bengaluru')),
  goal: z.string().trim()
    .max(COMMUNITY_GOAL_MAX, `Keep it under ${COMMUNITY_GOAL_MAX} characters`)
    .refine((goal) => countWords(goal) >= COMMUNITY_GOAL_MIN_WORDS, 'Please write more than 20 words'),
  rulesAccepted: z.literal('on', { error: 'Please agree to the community rules to apply' }),
})

export type CommunityApplication = z.infer<typeof communityApplicationSchema>
export type CommunityApplicationField = keyof CommunityApplication
