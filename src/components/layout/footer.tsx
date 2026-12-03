import Link from 'next/link'
import Image from 'next/image'
import { InstagramIcon, StravaIcon } from '@/components/ui/brand-icons'
import { NavLoadingLink } from './nav-loading-link'
import { FooterAccountColumn } from './footer-account-column'
import { FooterAnalyticsToggle } from './footer-analytics-toggle'
import { SLAY_UMBRELLA_LINE } from '@/content/slay'
import { SLAY_LOGOS } from '@/content/slay-photos'

// Every public page worth discovering. `/originals` was removed deliberately and
// will return when it is ready; nothing here should link to a route that does
// not resolve.
const EXPLORE_LINKS = [
  { title: 'Events',        href: '/events' },
  { title: 'Race calendar', href: '/race-calendar' },
  { title: 'Pricing',       href: '/pricing' },
  { title: 'About',         href: '/about' },
  { title: 'Milestones',    href: '/milestones' },
  { title: 'Leaderboard',   href: '/leaderboard' },
  { title: 'Blog',          href: '/blog' },
  { title: 'Team',          href: '/team' },
  { title: 'Partnerships',  href: '/partnerships' },
  { title: 'Slay Run Club', href: '/join-slay' },
  { title: 'Developers',    href: '/developers' },
]

const LEGAL_LINKS = [
  { title: 'Privacy Policy',    href: '/privacy-policy' },
  { title: 'Terms of Service',  href: '/terms-of-service' },
  { title: 'Contact Us',        href: '/contact-us' },
]

const INSTAGRAM_URL = 'https://www.instagram.com/stride_runclub_bengaluru/'
const STRAVA_URL    = 'https://strava.app.link/eFnB8k3rw2b'

type ColumnProps = { title: string; links: { title: string; href: string }[] }

function Column({ title, links }: ColumnProps) {
  return (
    <nav aria-label={`${title} links`} className='flex flex-col gap-3.5'>
      <p className='text-[10px] font-mono uppercase tracking-[0.25em] text-stride-yellow-accent'>
        {title}
      </p>
      <ul className='flex flex-col gap-3'>
        {links.map(link => (
          <li key={link.href}>
            <NavLoadingLink
              href={link.href}
              className='text-white/70 text-sm hover:text-stride-yellow-accent transition-colors duration-150 font-figtree inline-block'
            >
              {link.title}
            </NavLoadingLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

const STRIDE_LOGO = { src: '/assets/images/stride-logo-color-transparent.webp', width: 339, height: 128 }

// Sync server component — the auth-dependent Account column is a client
// island (FooterAccountColumn) so the footer never forces dynamic rendering.
export default function Footer() {
  return (
    <footer className='px-4 pb-8 pt-4 md:pb-14 md:pt-6'>
      <div className='mx-auto max-w-6xl overflow-hidden rounded-2xl bg-white/5 border border-white/10'>

        {/* ── Top ── brand block + link columns ── */}
        <div className='flex flex-col gap-10 px-6 pt-10 sm:px-10 sm:pt-12 md:flex-row md:items-start md:justify-between md:gap-16 md:px-14 md:pt-14'>

          {/* Brand — Stride × Slay lockup, sister-community line, socials */}
          <div className='flex flex-col gap-5 md:max-w-xs'>
            <div className='flex items-center gap-4'>
              <Link href='/' aria-label='Stride Run Club home' className='block shrink-0'>
                <Image
                  src={STRIDE_LOGO.src}
                  alt=''
                  width={STRIDE_LOGO.width}
                  height={STRIDE_LOGO.height}
                  sizes='112px'
                  className='h-10 w-auto object-contain'
                />
              </Link>
              <span aria-hidden className='font-figtree text-2xl font-light text-white/40'>×</span>
              <Link href='/join-slay' aria-label='Slay Run Club' className='block shrink-0'>
                <Image
                  src={SLAY_LOGOS.wordmarkLime.src}
                  alt=''
                  width={SLAY_LOGOS.wordmarkLime.width}
                  height={SLAY_LOGOS.wordmarkLime.height}
                  sizes='112px'
                  className='h-12 w-auto object-contain'
                />
              </Link>
            </div>
            <p className='text-white/70 text-sm leading-relaxed font-figtree'>
              {SLAY_UMBRELLA_LINE}
            </p>
            <div className='flex items-center gap-5'>
              <Link
                href={INSTAGRAM_URL}
                target='_blank'
                rel='noopener noreferrer'
                aria-label='Instagram'
                className='text-white/40 hover:text-pink-400 transition-colors duration-150'
              >
                <InstagramIcon className='size-5' />
              </Link>
              <Link
                href={STRAVA_URL}
                target='_blank'
                rel='noopener noreferrer'
                aria-label='Strava'
                className='text-white/40 hover:text-orange-400 transition-colors duration-150'
              >
                <StravaIcon className='size-5' />
              </Link>
            </div>
          </div>

          {/* ── Link columns ── 1 col mobile, 3 col tablet+ ── */}
          <div className='grid grid-cols-1 sm:grid-cols-3 gap-x-12 gap-y-10 md:gap-x-16'>
            <Column title='Explore' links={EXPLORE_LINKS} />
            <FooterAccountColumn />
            <Column title='Legal'   links={LEGAL_LINKS} />
          </div>
        </div>

        {/* ── Bottom bar — copyright + analytics choice + payments badge ── */}
        <div className='mx-6 mt-12 pt-6 border-t border-white/10 flex flex-col gap-4 sm:mx-10 sm:flex-row sm:items-center sm:justify-between md:mx-14'>
          <div className='flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-6'>
            <p className='text-white/70 text-xs font-figtree'>
              &copy; {new Date().getFullYear()} Stride Run Club, Bengaluru
            </p>
            <FooterAnalyticsToggle />
          </div>
          {/* Secure-payments trust badge — external asset from Razorpay's CDN */}
          <a
            href='https://razorpay.com/'
            target='_blank'
            rel='noopener noreferrer'
            aria-label='Payments secured by Razorpay'
            className='inline-block w-fit'
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              referrerPolicy='origin'
              src='https://badges.razorpay.com/badge-light.png'
              alt='Razorpay | Payment Gateway | Neobank'
              loading='lazy'
              fetchPriority='low'
              className='h-11.25 w-28.25'
            />
          </a>
        </div>

        {/* ── Closing wordmark — oversized tagline that bleeds off the card's bottom edge ── */}
        <p className='mt-6 -mb-[0.14em] select-none whitespace-nowrap text-center font-libre font-bold leading-none tracking-tight text-[clamp(2.75rem,12.5vw,9.75rem)] bg-linear-to-b from-stride-yellow-accent to-stride-yellow-accent/10 bg-clip-text text-transparent'>
          Move as One.
        </p>

      </div>
    </footer>
  )
}
