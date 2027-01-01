import { ShieldCheck, Flag, ScanLine, UserRound, type LucideIcon } from 'lucide-react'
import { ROLES } from '@/types/auth'

/** One icon per role, so a role reads the same in every place it is shown. */
const ROLE_ICONS: Record<string, LucideIcon> = {
  [ROLES.ADMIN]: ShieldCheck,
  [ROLES.STRIDE_LEAD]: Flag,
  [ROLES.CHECKIN_LEAD]: ScanLine,
  [ROLES.MEMBER]: UserRound,
  [ROLES.GUEST]: UserRound,
}

export function RoleIcon({ role, size = 12, className }: { role: string; size?: number; className?: string }) {
  const Icon = ROLE_ICONS[role] ?? UserRound
  return <Icon size={size} className={className} aria-hidden='true' />
}
