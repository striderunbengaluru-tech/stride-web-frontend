import { requireFullAdmin } from '@/lib/auth/admin-access'
import { approveCommunityInviteAction, rejectCommunityInviteAction } from '@/lib/actions/admin-community'
import { InviteApprovalsPage } from '@/components/admin/invite-approvals-page'

export const metadata = { title: 'Stride approvals — Admin' }

type PageProps = { searchParams: Promise<{ status?: string; page?: string }> }

/** Applications from /join-whatsapp-community. Approving one emails the Stride WhatsApp community link. */
export default async function AdminStrideApprovalsPage({ searchParams }: PageProps) {
  // ADMIN only. A LEAD reaching this route is redirected to check-in.
  await requireFullAdmin()

  return (
    <InviteApprovalsPage
      config={{
        table: 'community_invites',
        phoneColumn: 'contact_number',
        answerColumn: 'goal',
        migrationFile: 'supabase-migrations/2026-12-08-community-invites.sql',
      }}
      title='Stride approvals'
      description='Applications to the Stride Run Club WhatsApp community. Approving one emails the applicant the WhatsApp community link.'
      basePath='/admin/stride'
      searchParams={await searchParams}
      approveAction={approveCommunityInviteAction}
      rejectAction={rejectCommunityInviteAction}
    />
  )
}
