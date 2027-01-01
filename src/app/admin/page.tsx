import { ClubDashboard } from '@/components/admin/club-dashboard'
import { loadClubDashboard } from '@/lib/admin/club-dashboard'
import { requireFullAdmin } from '@/lib/auth/admin-access'

export const metadata = { title: 'Stride dashboard — Admin' }

export default async function StrideDashboardPage() {
  // ADMIN only. A lead reaching this route is redirected to check-in.
  await requireFullAdmin()
  return <ClubDashboard data={await loadClubDashboard('stride')} />
}
