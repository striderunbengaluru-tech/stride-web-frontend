/** Result of approving or rejecting a community application (Slay or Stride). */
export type InviteReviewResult = { ok: true } | { error: string }

export const INVITE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const
export type InviteStatus = (typeof INVITE_STATUSES)[number]
