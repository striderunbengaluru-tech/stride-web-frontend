'use client'

import { useEffect } from 'react'

/**
 * Asks before unsaved work is lost.
 *
 * Two ways out of a page, two guards: closing or reloading the tab raises the
 * browser's own "Leave site?" dialog, and a click on a link inside the app
 * (the sidebar, a Back button) raises a confirm with `message`. The browser's
 * back button is not covered: the App Router gives no hook to stop it.
 */
export function useUnsavedChangesGuard(dirty: boolean, message: string) {
  useEffect(() => {
    if (!dirty) return

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = '' // Chromium shows its dialog only when this is set.
    }

    // Capture phase on the document, so this runs before the link's own handler.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank' || link.hasAttribute('download')) return
      const to = new URL(link.href, window.location.href)
      if (to.origin === window.location.origin && to.pathname === window.location.pathname) return
      if (window.confirm(message)) return
      event.preventDefault()
      event.stopPropagation()
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty, message])
}
