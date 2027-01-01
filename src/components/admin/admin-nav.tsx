'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import {
  CalendarDays,
  ShoppingBag,
  Users,
  ScanLine,
  GraduationCap,
  Flag,
  MessageCircle,
  Zap,
  Gem,
  Waypoints,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react'
import { NavLoadingLink } from '@/components/layout/nav-loading-link'
import { ROLES, roleLabel, type Role } from '@/types/auth'
import { RoleIcon } from '@/components/ui/role-icon'
import { CLUB_BRAND } from '@/components/admin/club-brand'

type NavChild = { href: string; label: string }
type ClubLogo = { src: string; width: number; height: number }
type NavItem = {
  href: string
  label: string
  /** A lucide icon, or a club's logo drawn in the icon's place. */
  icon: LucideIcon | ClubLogo
  exact?: boolean
  /** Pages inside this section, listed under it while the section is open. */
  children?: NavChild[]
}
type NavGroup = { label: string; items: NavItem[] }

const CHECK_IN: NavItem = { href: '/admin/check-in', label: 'Check-in', icon: ScanLine }

// One dashboard per club, each marked with that club's own logo.
const DASHBOARDS: NavItem[] = [
  { href: CLUB_BRAND.stride.href, label: 'Stride dashboard', icon: CLUB_BRAND.stride.mark, exact: true },
  { href: CLUB_BRAND.slay.href, label: 'Slay dashboard', icon: CLUB_BRAND.slay.mark },
]

// Grouped by what an admin is doing rather than by table: running events,
// deciding who gets in, looking after members, and the shop. Check-in and the
// dashboard sit above the groups — one is the job on run day, the other is home.
const NAV_GROUPS: NavGroup[] = [
  { label: 'Events', items: [
    { href: '/admin/events', label: 'Events', icon: CalendarDays, children: [
      { href: '/admin/events',     label: 'All events' },
      { href: '/admin/events/new', label: 'New event' },
    ] },
    { href: '/admin/routes', label: 'Routes', icon: Waypoints, children: [
      { href: '/admin/routes',     label: 'All routes' },
      { href: '/admin/routes/new', label: 'New route' },
    ] },
    { href: '/admin/race-calendar', label: 'Race calendar', icon: Flag, children: [
      { href: '/admin/race-calendar',     label: 'All races' },
      { href: '/admin/race-calendar/new', label: 'New race' },
    ] },
  ] },
  { label: 'Approvals', items: [
    { href: '/admin/stride', label: 'Stride applications', icon: MessageCircle },
    { href: '/admin/slay',   label: 'Slay applications',   icon: Zap },
    { href: '/admin/stride-select', label: 'Select applications', icon: Gem },
  ] },
  { label: 'Members', items: [
    { href: '/admin/users',      label: 'Users',      icon: Users },
    { href: '/admin/graduation', label: 'Graduation', icon: GraduationCap },
  ] },
  { label: 'Shop', items: [
    { href: '/admin/products', label: 'Products', icon: ShoppingBag },
  ] },
]

/**
 * The pages each lead role may reach besides check-in. Kept in step with
 * lib/auth/admin-access. A CHECKIN_LEAD has none: check-in is their whole portal.
 */
const LEAD_LINKS: Partial<Record<Role, readonly string[]>> = {
  [ROLES.STRIDE_LEAD]: ['/admin/events'],
  [ROLES.CHECKIN_LEAD]: [],
}

function isActive(pathname: string, { href, exact }: NavItem) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
}

/** Trailing slashes differ between a typed URL and a client navigation. */
function samePath(pathname: string, href: string) {
  return pathname.replace(/\/$/, '') === href
}

// One row: 44px in the mobile drawer for thumbs, 32px in the desktop sidebar.
// The current page is marked with a lighter surface, not with brand yellow —
// yellow is kept for Check-in, the one action in this column.
const ROW = 'flex items-center rounded-md px-2 min-h-11 md:min-h-8 text-sm md:text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40'
const ROW_ACTIVE = 'bg-white/8 text-white font-medium'
const ROW_IDLE = 'text-white/60 hover:bg-white/4 hover:text-white'

function isClubLogo(icon: NavItem['icon']): icon is ClubLogo {
  return typeof icon === 'object' && 'src' in icon
}

function NavIcon({ icon: Icon, active }: { icon: LucideIcon; active: boolean }) {
  return <Icon size={15} strokeWidth={1.75} className={clsx('shrink-0', active ? 'text-white' : 'text-white/45')} />
}

/** Active item stays a plain Link with aria-current; inactive ones show a spinner while loading. */
function NavItemLink({ item, active, current, onNavigate }: {
  item: NavItem
  /** This item's section is open. */
  active: boolean
  /** This exact page is the one on screen. */
  current: boolean
  onNavigate?: () => void
}) {
  const { href, label, icon } = item
  const className = clsx(ROW, active ? ROW_ACTIVE : ROW_IDLE)
  const inner = (
    <span className='flex min-w-0 items-center gap-2'>
      {isClubLogo(icon) ? (
        // Fixed box so a wide wordmark and a tall mark take the same room.
        <span className={clsx('flex h-5 w-10 shrink-0 items-center justify-center', !active && 'opacity-70')}>
          <Image src={icon.src} alt='' width={icon.width} height={icon.height} className='max-h-5 w-auto max-w-full object-contain' />
        </span>
      ) : (
        <NavIcon icon={icon} active={active} />
      )}
      <span className='line-clamp-1'>{label}</span>
    </span>
  )
  if (active) {
    return <Link href={href} className={className} aria-current={current ? 'page' : undefined} onClick={onNavigate}>{inner}</Link>
  }
  return <NavLoadingLink href={href} pendingClassName='text-white' className={className} onClick={onNavigate}>{inner}</NavLoadingLink>
}

/** The pages inside an open section, hung off a hairline under its row. */
function NavChildren({ items, pathname, onNavigate }: { items: NavChild[]; pathname: string; onNavigate?: () => void }) {
  return (
    <ul className='mt-0.5 ml-[15px] flex flex-col gap-0.5 border-l border-white/10 pl-2.5'>
      {items.map(child => {
        const current = samePath(pathname, child.href)
        return (
          <li key={child.href}>
            <Link
              href={child.href}
              aria-current={current ? 'page' : undefined}
              onClick={onNavigate}
              className={clsx(ROW, current ? 'text-white font-medium' : 'text-white/50 hover:bg-white/4 hover:text-white')}
            >
              <span className='line-clamp-1'>{child.label}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function NavRow({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate?: () => void }) {
  const active = isActive(pathname, item)
  // With sub-pages listed beneath it, the section row is a heading for them:
  // the sub-page carries the "you are here" mark instead.
  const hasChildren = Boolean(item.children?.length)
  return (
    <li>
      <NavItemLink item={item} active={active} current={active && !hasChildren} onNavigate={onNavigate} />
      {active && item.children && <NavChildren items={item.children} pathname={pathname} onNavigate={onNavigate} />}
    </li>
  )
}

function CheckInButton({ active, onNavigate }: { active: boolean; onNavigate?: () => void }) {
  const className = clsx(
    'flex items-center justify-center gap-2 rounded-md px-3 min-h-11 md:min-h-9 text-sm font-semibold bg-stride-yellow-accent text-copy-black transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
    active
      ? 'ring-2 ring-stride-yellow-accent/40 ring-offset-2 ring-offset-stride-purple-primary'
      : 'hover:bg-stride-yellow-accent/90',
  )
  const inner = (
    <>
      <ScanLine size={15} strokeWidth={2.25} className='shrink-0' />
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

function NavGroups({ top, groups, pathname, onNavigate }: {
  /** Ungrouped rows shown above the first group. */
  top: NavItem[]
  groups: NavGroup[]
  pathname: string
  onNavigate?: () => void
}) {
  return (
    <div className='flex flex-col gap-4'>
      {top.length > 0 && (
        <ul className='flex flex-col gap-0.5'>
          {top.map(item => <NavRow key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />)}
        </ul>
      )}
      {groups.map(group => (
        <div key={group.label}>
          <p className='px-2 mb-1 text-[11px] font-medium text-white/40'>{group.label}</p>
          <ul className='flex flex-col gap-0.5'>
            {group.items.map(item => <NavRow key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />)}
          </ul>
        </div>
      ))}
    </div>
  )
}

/** Outline, not a yellow fill: it labels the session, it is not something to press. */
function RoleBadge({ role }: { role: Role }) {
  return (
    <span className='inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-white/15 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-white/70'>
      <RoleIcon role={role} size={10} />
      {roleLabel(role)}
    </span>
  )
}

/**
 * "Hey Asha" — first name only. The viewer's name falls back to their email
 * when the profile has none, and an address is not something to greet with.
 */
function greeting(name: string) {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return first && !first.includes('@') ? `Hey ${first}` : 'Hey'
}

export function AdminNav({ role, name }: { role: Role; name: string }) {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)

  const leadLinks = role === ROLES.ADMIN ? null : LEAD_LINKS[role] ?? []
  const isLead = leadLinks !== null
  // Presentation only — hiding a link is a courtesy, not a control. Every route
  // behind these links calls its own guard, so a lead who types the URL still
  // lands back on check-in.
  const groups = leadLinks
    ? NAV_GROUPS
        .map(g => ({ ...g, items: g.items.filter(i => leadLinks.includes(i.href)) }))
        .filter(g => g.items.length > 0)
    : NAV_GROUPS
  const top = isLead ? [] : DASHBOARDS

  const checkInActive = isActive(pathname, CHECK_IN)
  const current = checkInActive
    ? CHECK_IN
    : [...top, ...groups.flatMap(g => g.items)].find(i => isActive(pathname, i))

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
      <aside className='hidden md:block self-start sticky top-28 h-[calc(100dvh-7rem)] w-56 shrink-0 overflow-y-auto border-r border-white/10'>
        <nav aria-label='Admin' className='flex flex-col gap-4 p-3'>
          <div className='flex items-center justify-between gap-2 px-2 pt-1'>
            <p className='min-w-0 line-clamp-1 break-all text-[13px] font-semibold text-white'>{greeting(name)}</p>
            <RoleBadge role={role} />
          </div>
          <CheckInButton active={checkInActive} />
          <NavGroups top={top} groups={groups} pathname={pathname} />
        </nav>
      </aside>

      {/* ── Mobile: current page + menu drawer ── */}
      <div className='md:hidden sticky top-28 z-40'>
        <div className='flex items-center gap-2 h-14 pl-4 pr-2 bg-stride-purple-primary/95 backdrop-blur-xl border-b border-white/10 shadow-lg shadow-black/20'>
          <RoleBadge role={role} />
          <p className='flex-1 min-w-0 text-[15px] font-semibold leading-none text-white truncate'>{current?.label ?? 'Admin'}</p>
          <button
            type='button'
            onClick={() => setMenuOpen(open => !open)}
            aria-expanded={menuOpen}
            aria-controls='admin-mobile-menu'
            className='inline-flex items-center gap-1.5 rounded-md px-3 min-h-11 text-sm font-medium text-white/80 hover:text-white hover:bg-white/8 aria-expanded:bg-white/8 aria-expanded:text-white transition-colors'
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
              className='absolute inset-x-0 top-full max-h-[70dvh] overflow-y-auto bg-stride-purple-primary/95 backdrop-blur-xl border-b border-white/15 shadow-xl shadow-black/30 p-3'
            >
              <NavGroups top={top} groups={groups} pathname={pathname} onNavigate={closeMenu} />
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
