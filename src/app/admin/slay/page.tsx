import { requireFullAdmin } from '@/lib/auth/admin-access'
import { approveSlayInviteAction, rejectSlayInviteAction } from '@/lib/actions/admin-slay'
import { InviteApprovalsPage } from '@/components/admin/invite-approvals-page'

export const metadata = { title: 'Slay approvals — Admin' }

type PageProps = { searchParams: Promise<{ status?: string; page?: string }> }

/** Applications from the /join-slay form. Approving one emails the Slay WhatsApp community link. */
export default async function AdminSlayApprovalsPage({ searchParams }: PageProps) {
  // ADMIN only. A LEAD reaching this route is redirected to check-in.
  await requireFullAdmin()

  return (
    <InviteApprovalsPage
      config={{
        table: 'slay_invites',
        phoneColumn: 'whatsapp',
        answerColumn: 'reason',
        migrationFile: 'supabase-migrations/2026-11-07-slay-invites.sql',
      }}
      title='Slay approvals'
      description='Applications from the Slay Run Club page. Approving one emails the applicant the WhatsApp community link.'
      basePath='/admin/slay'
      searchParams={await searchParams}
      approveAction={approveSlayInviteAction}
      rejectAction={rejectSlayInviteAction}
    />
  )
}
