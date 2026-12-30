import { z } from 'zod'
import { PHONE_DIGITS, PHONE_PATTERN } from '@/lib/utils/phone'

export const SELECT_NAME_MAX = 80
export const SELECT_REASON_MIN = 10
export const SELECT_REASON_MAX = 500

// Instagram's own rule: 1–30 letters, digits, periods and underscores.
const INSTAGRAM_HANDLE = /^[A-Za-z0-9._]{1,30}$/

export const selectWaitlistSchema = z.object({
  fullName: z.string().trim()
    .min(2, 'Please enter your full name')
    .max(SELECT_NAME_MAX, `Keep your name under ${SELECT_NAME_MAX} characters`),
  // Lower-cased so the one-entry-per-email index matches regardless of case.
  email: z.string().trim().toLowerCase()
    .pipe(z.email('Enter a valid email address').max(254, 'Enter a valid email address')),
  phone: z.string().trim()
    .regex(PHONE_PATTERN, `Enter your ${PHONE_DIGITS}-digit phone number (digits only)`),
  // Stored without the '@' so `@name` and `name` are the same person.
  instagram: z.string().trim()
    .transform((handle) => handle.replace(/^@/, ''))
    .pipe(z.string().regex(INSTAGRAM_HANDLE, 'Enter a valid Instagram ID, like @yourhandle')),
  reason: z.string().trim()
    .min(SELECT_REASON_MIN, `Tell us a little more, at least ${SELECT_REASON_MIN} characters`)
    .max(SELECT_REASON_MAX, `Keep it under ${SELECT_REASON_MAX} characters`),
})

export type SelectWaitlistEntry = z.infer<typeof selectWaitlistSchema>
export type SelectWaitlistField = keyof SelectWaitlistEntry
