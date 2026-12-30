import { requireFullAdmin } from '@/lib/auth/admin-access'
import { approveSelectEntryAction, rejectSelectEntryAction } from '@/lib/actions/admin-stride-select'
import { InviteApprovalsPage } from '@/components/admin/invite-approvals-page'

export const metadata = { title: 'Stride Select applications — Admin' }

type PageProps = { searchParams: Promise<{ status?: string; page?: string }> }

/** Applications from the /stride-select waitlist form. Approving one sends no email. */
export default async function AdminStrideSelectPage({ searchParams }: PageProps) {
  // ADMIN only. A LEAD reaching this route is redirected to check-in.
  await requireFullAdmin()

  return (
    <InviteApprovalsPage
      config={{
        table: 'stride_select_waitlist',
        phoneColumn: 'phone',
        answerColumn: 'reason',
        migrationFile: 'supabase-migrations/2026-12-30-stride-select-waitlist-phone.sql',
      }}
      title='Stride Select applications'
      description='Applications from the Stride Select waitlist form. Approving or rejecting one sends no email.'
      basePath='/admin/stride-select'
      searchParams={await searchParams}
      approveAction={approveSelectEntryAction}
      rejectAction={rejectSelectEntryAction}
      approveLabel={{ idle: 'Approve', busy: 'Approving…' }}
    />
  )
}
