'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  CalendarDays,
  ShoppingBag,
  Users,
  ScanLine,
  GraduationCap,
  Flag,
  MessageCircle,
  Zap,
} from 'lucide-react'
import { NavLoadingLink } from '@/components/layout/nav-loading-link'
import { StravaIcon } from '@/components/ui/brand-icons'
import { ROLES, type Role } from '@/types/auth'

/**
 * Strava's own glyph — the one the footer uses — in a lucide-shaped wrapper so
 * it sits in the same icon slot. `strokeWidth` is accepted and ignored: the
 * brand mark is a filled path.
 */
function StravaNavIcon({ size, className }: { size?: number; strokeWidth?: number; className?: string }) {
  return <StravaIcon size={size} className={className} />
}

const navLinks = [
  { href: '/admin',               label: 'Dashboard',      icon: LayoutDashboard, exact: true },
  { href: '/admin/events',        label: 'Events',         icon: CalendarDays },
  { href: '/admin/race-calendar', label: 'Race calendar',  icon: Flag },
  { href: '/admin/products',      label: 'Products',       icon: ShoppingBag },
  { href: '/admin/users',         label: 'Users',          icon: Users },
  { href: '/admin/graduation',    label: 'Graduation',     icon: GraduationCap },
  { href: '/admin/strava',        label: 'Strava',         icon: StravaNavIcon },
  { href: '/admin/stride',        label: 'Stride Approvals', icon: MessageCircle },
  { href: '/admin/slay',          label: 'Slay Approvals', icon: Zap },
  { href: '/admin/check-in',      label: 'Check-in',       icon: ScanLine },
]

/** The routes a LEAD may reach. Kept in step with lib/auth/admin-access. */
const LEAD_LINKS = ['/admin/events', '/admin/check-in']

export function AdminNav({ role }: { role: Role }) {
  const pathname = usePathname()

  const isLead = role === ROLES.LEAD
  // Presentation only — hiding a link is a courtesy, not a control. Every route
  // behind these tabs calls requireFullAdmin() for itself, so a lead who types
  // the URL still lands back on check-in.
  const links = isLead
    ? navLinks.filter(link => LEAD_LINKS.includes(link.href))
    : navLinks

  function isActive(href: string, exact?: boolean) {
    if (exact) return pathname === href
    return pathname.startsWith(href)
  }

  const checkInActive = isActive('/admin/check-in')

  return (
    <>
      {/* ── Admin nav — shown on every screen size, scrolls horizontally on mobile ── */}
      <nav className='sticky top-28 z-40 bg-stride-purple-primary/95 backdrop-blur-xl border-b border-white/10 shadow-lg shadow-black/20'>
        <div className='max-w-6xl mx-auto px-4 sm:px-6'>
          <div className='flex items-center gap-1 h-12 overflow-x-auto scrollbar-hide'>

            {/* Role badge — names the access the viewer actually has */}
            <span className='text-xs font-bold text-stride-yellow-accent bg-stride-yellow-accent/10 border border-stride-yellow-accent/25 px-2.5 py-1 rounded-md tracking-widest font-mono uppercase shrink-0 mr-2'>
              {isLead ? 'Lead' : 'Admin'}
            </span>

            {/* Separator */}
            <div className='h-5 w-px bg-white/10 shrink-0 mr-1' aria-hidden='true' />

            {/* Nav links. Active item stays a plain Link (you're already there,
                so it needs aria-current, not a spinner). Inactive items use
                NavLoadingLink so a tap immediately shows a spinner + yellow
                label while the destination segment loads — no dead-tap feel. */}
            {links.map(({ href, label, icon: Icon, exact }) => {
              const active = isActive(href, exact)
              const className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-stride-yellow-accent text-copy-black shadow-sm'
                  : 'text-white/50 hover:text-white hover:bg-white/8'
              }`
              const inner = (
                <>
                  <Icon size={14} strokeWidth={active ? 2.5 : 2} className='shrink-0' />
                  <span>{label}</span>
                </>
              )
              return active ? (
                <Link key={href} href={href} className={className} aria-current='page'>
                  {inner}
                </Link>
              ) : (
                <NavLoadingLink key={href} href={href} className={className}>
                  {inner}
                </NavLoadingLink>
              )
            })}
          </div>
        </div>
      </nav>

      {/* ── Mobile floating CTA — only Check-in, bottom-left ── */}
      {!checkInActive && (
        <Link
          href='/admin/check-in'
          className='md:hidden fixed bottom-6 right-4 z-40 inline-flex items-center gap-2 bg-stride-yellow-accent text-copy-black font-bold text-sm px-4 py-3 rounded-full shadow-xl shadow-stride-yellow-accent/25 hover:scale-[1.03] active:scale-[0.97] transition-transform min-h-12'
          aria-label='Open check-in'
        >
          <ScanLine size={16} strokeWidth={2.5} />
          Check-in
        </Link>
      )}
    </>
  )
}
