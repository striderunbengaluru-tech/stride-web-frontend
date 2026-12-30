import Link from 'next/link'
import { NavbarLogo, NavbarSlayLogo } from './navbar-logo'
import { NavbarAuth } from './navbar-auth'

// Sync server component — no cookies()/auth here. The auth-dependent corner
// is the <NavbarAuth /> client island, which keeps the root layout (and
// therefore every public page) statically prerenderable.
const Navbar = () => {
  return (
    <div className='fixed top-0 left-0 right-0 z-50'>
      {/* The admin layout adds its own glassmorphic strip behind the navbar.
          On public pages the floating pill stands on its own. */}
      <div className='relative pt-4 flex justify-center px-4'>
      <nav
        aria-label='Main navigation'
        // This bar is `fixed` over scrolling content, so its backdrop-filter is
        // re-evaluated on every scroll frame — the costliest blur on the site for
        // low-end mobile. Below `md` we use a much smaller radius and a more
        // opaque backing (which keeps nav text contrast at or above where it was);
        // desktop keeps the full frosted effect.
        className='relative w-full max-w-6xl min-h-[60px] flex items-center justify-between gap-6 rounded-2xl border border-copy-white/10 bg-copy-black/55 md:bg-copy-black/30 px-5 py-3 backdrop-blur-sm md:backdrop-blur-xl'
      >
        {/* Logo — centered on mobile, left on sm+. Centered via inset-x + mx-auto
            (layout, pixel-snapped) instead of left-1/2 -translate-x-1/2: the
            composited transform lands on half-pixel offsets when the nav width
            is odd, which rasterizes the SVG blurry on mobile. */}
        <Link
          href='/'
          className='nav-logo-stride absolute inset-0 mx-auto w-fit flex items-center sm:static sm:mx-0 sm:w-auto shrink-0'
          aria-label='Stride Run Club home'
        >
          <NavbarLogo />
        </Link>
        {/* Slay Run Club's mark, in the same slot. Hidden everywhere except a
            Slay-branded event page, where slay.css swaps the two — the navbar
            is part of the static shell and cannot know which event it sits
            above, so the page announces itself and CSS does the rest. */}
        <Link
          href='/join-slay'
          className='nav-logo-slay absolute inset-0 mx-auto w-fit hidden items-center sm:static sm:mx-0 sm:w-auto shrink-0'
          aria-label='Slay Run Club'
        >
          <NavbarSlayLogo />
        </Link>

        {/* Auth corner — user menu or logged-out CTAs, resolved client-side */}
        <div className='flex items-center gap-3 shrink-0 ml-auto sm:ml-0'>
          <NavbarAuth />
        </div>
      </nav>
      </div>
    </div>
  )
}

export default Navbar
