'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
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
  Menu,
  X,
  type LucideIcon,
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

type NavItem = {
  href: string
  label: string
  icon: LucideIcon | typeof StravaNavIcon
  exact?: boolean
}
type NavGroup = { label: string; items: NavItem[] }

const CHECK_IN: NavItem = { href: '/admin/check-in', label: 'Check-in', icon: ScanLine }

// Grouped so every section stays visible as the portal grows — a flat tab
// strip pushed the last tabs off-screen. Check-in is pinned above the groups.
const NAV_GROUPS: NavGroup[] = [
  { label: 'Overview', items: [
    { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  ] },
  { label: 'Events', items: [
    { href: '/admin/events',        label: 'Events',        icon: CalendarDays },
    { href: '/admin/race-calendar', label: 'Race calendar', icon: Flag },
  ] },
  { label: 'Approvals', items: [
    { href: '/admin/stride', label: 'Stride approvals', icon: MessageCircle },
    { href: '/admin/slay',   label: 'Slay approvals',   icon: Zap },
  ] },
  { label: 'Members', items: [
    { href: '/admin/users',      label: 'Users',      icon: Users },
    { href: '/admin/graduation', label: 'Graduation', icon: GraduationCap },
    { href: '/admin/strava',     label: 'Strava',     icon: StravaNavIcon },
  ] },
  { label: 'Shop', items: [
    { href: '/admin/products', label: 'Products', icon: ShoppingBag },
  ] },
]

/** The pages a LEAD may reach besides check-in. Kept in step with lib/auth/admin-access. */
const LEAD_LINKS = ['/admin/events']

function isActive(pathname: string, { href, exact }: NavItem) {
  return exact ? pathname === href : pathname.startsWith(href)
}

/** Active item stays a plain Link with aria-current; inactive ones show a spinner while loading. */
function NavItemLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  const { href, label, icon: Icon } = item
  const className = clsx(
    'flex items-center gap-2.5 rounded-md px-3 min-h-10 text-sm transition-colors',
    active
      ? 'text-stride-yellow-accent font-semibold'
      : 'text-white/65 font-medium hover:text-white',
  )
  const inner = (
    <>
      <Icon size={16} strokeWidth={active ? 2.25 : 1.75} className='shrink-0' />
      <span className='truncate'>{label}</span>
    </>
  )
  if (active) {
    return <Link href={href} className={className} aria-current='page' onClick={onNavigate}>{inner}</Link>
  }
  return <NavLoadingLink href={href} className={className} onClick={onNavigate}>{inner}</NavLoadingLink>
}

function CheckInButton({ active, onNavigate }: { active: boolean; onNavigate?: () => void }) {
  const className = clsx(
    'flex items-center justify-center gap-2 rounded-md px-3 min-h-11 text-sm font-bold bg-stride-yellow-accent text-copy-black transition-colors',
    active
      ? 'ring-2 ring-stride-yellow-accent/40 ring-offset-2 ring-offset-stride-purple-primary'
      : 'hover:bg-stride-yellow-accent/90',
  )
  const inner = (
    <>
      <ScanLine size={16} strokeWidth={2.5} className='shrink-0' />
      Check-in
    </>
  )
  if (active) {
    return <Link href={CHECK_IN.href} aria-current='page' className={className} onClick={onNavigate}>{inner}</Link>
  }
  return (
    <NavLoadingLink href={CHECK_IN.href} pendingClassName='text-copy-black/70' className={className} onClick={onNavigate}>
      {inner}
    </NavLoadingLink>
  )
}

function NavGroups({ groups, pathname, onNavigate }: { groups: NavGroup[]; pathname: string; onNavigate?: () => void }) {
  return (
    <div className='flex flex-col gap-5'>
      {groups.map(group => (
        <div key={group.label}>
          <p className='px-3 mb-1.5 text-[11px] font-mono font-semibold uppercase tracking-widest text-white/50'>
            {group.label}
          </p>
          <ul className='flex flex-col gap-0.5'>
            {group.items.map(item => (
              <li key={item.href}>
                <NavItemLink item={item} active={isActive(pathname, item)} onNavigate={onNavigate} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function RoleBadge({ isLead }: { isLead: boolean }) {
  return (
    <span className='inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-widest text-copy-black bg-stride-yellow-accent'>
      {isLead ? 'Lead' : 'Admin'}
    </span>
  )
}

export function AdminNav({ role }: { role: Role }) {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)

  const isLead = role === ROLES.LEAD
  // Presentation only — hiding a link is a courtesy, not a control. Every route
  // behind these links calls requireFullAdmin() for itself, so a lead who types
  // the URL still lands back on check-in.
  const groups = isLead
    ? NAV_GROUPS
        .map(g => ({ ...g, items: g.items.filter(i => LEAD_LINKS.includes(i.href)) }))
        .filter(g => g.items.length > 0)
    : NAV_GROUPS

  const checkInActive = isActive(pathname, CHECK_IN)
  const current = checkInActive
    ? CHECK_IN
    : groups.flatMap(g => g.items).find(i => isActive(pathname, i))

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  return (
    <>
      {/* ── Desktop / tablet: sticky grouped sidebar ── */}
      <aside className='hidden md:block self-start sticky top-28 h-[calc(100dvh-7rem)] w-60 shrink-0 overflow-y-auto border-r border-white/10 bg-white/4'>
        <nav aria-label='Admin' className='flex flex-col gap-5 p-4'>
          <div className='px-3'>
            <RoleBadge isLead={isLead} />
          </div>
          <CheckInButton active={checkInActive} />
          <NavGroups groups={groups} pathname={pathname} />
        </nav>
      </aside>

      {/* ── Mobile: current page + menu drawer ── */}
      <div className='md:hidden sticky top-28 z-40'>
        <div className='flex items-center gap-2 h-14 pl-4 pr-2 bg-stride-purple-primary/95 backdrop-blur-xl border-b border-white/10 shadow-lg shadow-black/20'>
          <RoleBadge isLead={isLead} />
          <p className='flex-1 min-w-0 text-[15px] font-semibold leading-none text-white truncate'>{current?.label ?? 'Admin'}</p>
          <button
            type='button'
            onClick={() => setMenuOpen(open => !open)}
            aria-expanded={menuOpen}
            aria-controls='admin-mobile-menu'
            className='inline-flex items-center gap-1.5 rounded-md px-3 min-h-11 text-sm font-medium text-white/80 hover:text-white hover:bg-white/8 aria-expanded:text-stride-yellow-accent transition-colors'
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
            Menu
          </button>
        </div>

        {menuOpen && (
          <>
            <button
              type='button'
              aria-label='Close menu'
              onClick={closeMenu}
              className='fixed inset-0 top-42 bg-black/40'
            />
            <nav
              id='admin-mobile-menu'
              aria-label='Admin'
              className='absolute inset-x-0 top-full max-h-[70dvh] overflow-y-auto bg-stride-purple-primary/95 backdrop-blur-xl border-b border-white/15 shadow-xl shadow-black/30 p-4'
            >
              <NavGroups groups={groups} pathname={pathname} onNavigate={closeMenu} />
            </nav>
          </>
        )}
      </div>

      {/* ── Mobile floating Check-in — thumb reach, hidden on the check-in page ── */}
      {!checkInActive && (
        <Link
          href={CHECK_IN.href}
          className='md:hidden fixed bottom-6 right-4 z-40 inline-flex items-center gap-2 bg-stride-yellow-accent text-copy-black font-bold text-sm px-4 py-3 rounded-md shadow-xl shadow-stride-yellow-accent/25 hover:scale-[1.03] active:scale-[0.97] transition-transform min-h-12'
          aria-label='Open check-in'
        >
          <ScanLine size={16} strokeWidth={2.5} />
          Check-in
        </Link>
      )}
    </>
  )
}
