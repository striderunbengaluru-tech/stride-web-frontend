'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { adminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/actions/require-admin'
import type { InviteReviewResult, InviteStatus } from '@/types/invite-review'

const ADMIN_SELECT_PATH = '/admin/stride-select'

const entryIdSchema = z.uuid()

type Decision = Exclude<InviteStatus, 'PENDING'>

/**
 * Moves one waitlist entry PENDING → APPROVED or REJECTED. The update is
 * conditional on PENDING, so two admins clicking at once cannot both decide.
 * Callers must have passed requireAdmin() already.
 */
async function reviewEntry(entryId: string, decision: Decision, actorName: string): Promise<InviteReviewResult> {
  const id = entryIdSchema.safeParse(entryId)
  if (!id.success) return { error: 'That application could not be found.' }

  const { data: updated, error } = await adminClient
    .from('stride_select_waitlist')
    .update({ status: decision, reviewed_at: new Date().toISOString(), reviewed_by: actorName })
    .eq('id', id.data)
    .eq('status', 'PENDING')
    .select('id')
    .maybeSingle()

  if (error) {
    console.error(`[stride-select] marking an entry ${decision} failed:`, error.message)
    return { error: 'Could not save that right now. Please try again.' }
  }
  if (!updated) return { error: 'This application has already been reviewed.' }

  revalidatePath(ADMIN_SELECT_PATH)
  return { ok: true }
}

/** Approves a pending Stride Select application. No email is sent. */
export async function approveSelectEntryAction(entryId: string): Promise<InviteReviewResult> {
  const { actorName } = await requireAdmin()
  return reviewEntry(entryId, 'APPROVED', actorName)
}

/** Rejects a pending Stride Select application. No email is sent. */
export async function rejectSelectEntryAction(entryId: string): Promise<InviteReviewResult> {
  const { actorName } = await requireAdmin()
  return reviewEntry(entryId, 'REJECTED', actorName)
}
