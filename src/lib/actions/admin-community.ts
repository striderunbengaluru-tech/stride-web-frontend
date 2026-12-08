'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { adminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/actions/require-admin'
import { sendEmail } from '@/lib/email/brevo'
import { communityInviteApprovedEmail } from '@/lib/email/templates'
import type { InviteReviewResult } from '@/types/invite-review'

const ADMIN_STRIDE_PATH = '/admin/stride'

/**
 * The Stride WhatsApp community invite link. An env var, not a constant: it is
 * only ever meant to reach approved applicants, so it stays out of the repo and
 * out of every client bundle.
 */
const WHATSAPP_URL_ENV = 'STRIDE_COMMUNITY_WHATSAPP_URL'
const WHATSAPP_INVITE_PREFIX = 'https://chat.whatsapp.com/'

const inviteIdSchema = z.uuid()

/**
 * Approves a pending application and emails the WhatsApp community link.
 * Claim, then send — same as approveSlayInviteAction: an APPROVED row must mean
 * the applicant actually got the link, so a failed send reverts it to PENDING.
 */
export async function approveCommunityInviteAction(inviteId: string): Promise<InviteReviewResult> {
  const { actorName } = await requireAdmin()

  const id = inviteIdSchema.safeParse(inviteId)
  if (!id.success) return { error: 'That application could not be found.' }

  const whatsappUrl = process.env[WHATSAPP_URL_ENV]?.trim()
  if (!whatsappUrl?.startsWith(WHATSAPP_INVITE_PREFIX)) {
    return { error: `The Stride WhatsApp invite link isn't configured. Set ${WHATSAPP_URL_ENV} in Vercel, then try again.` }
  }

  const { data: claimed, error: claimError } = await adminClient
    .from('community_invites')
    .update({ status: 'APPROVED', reviewed_at: new Date().toISOString(), reviewed_by: actorName })
    .eq('id', id.data)
    .eq('status', 'PENDING')
    .select('full_name, email')
    .maybeSingle()

  if (claimError) {
    console.error('[community] approve: claiming the application failed:', claimError.message)
    return { error: 'Could not approve right now. Please try again.' }
  }
  if (!claimed) return { error: 'This application has already been reviewed.' }

  const { subject, htmlContent } = communityInviteApprovedEmail({ fullName: claimed.full_name, whatsappUrl })
  const sent = await sendEmail({ to: claimed.email, toName: claimed.full_name, subject, htmlContent })

  if (!sent) {
    await adminClient
      .from('community_invites')
      .update({ status: 'PENDING', reviewed_at: null, reviewed_by: null })
      .eq('id', id.data)
    return { error: 'The invite email could not be sent, so the application is still pending. Please try again.' }
  }

  revalidatePath(ADMIN_STRIDE_PATH)
  return { ok: true }
}

/** Rejects a pending application. No email is sent. */
export async function rejectCommunityInviteAction(inviteId: string): Promise<InviteReviewResult> {
  const { actorName } = await requireAdmin()

  const id = inviteIdSchema.safeParse(inviteId)
  if (!id.success) return { error: 'That application could not be found.' }

  const { data: updated, error } = await adminClient
    .from('community_invites')
    .update({ status: 'REJECTED', reviewed_at: new Date().toISOString(), reviewed_by: actorName })
    .eq('id', id.data)
    .eq('status', 'PENDING')
    .select('id')
    .maybeSingle()

  if (error) {
    console.error('[community] reject failed:', error.message)
    return { error: 'Could not reject right now. Please try again.' }
  }
  if (!updated) return { error: 'This application has already been reviewed.' }

  revalidatePath(ADMIN_STRIDE_PATH)
  return { ok: true }
}
