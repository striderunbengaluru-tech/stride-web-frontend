'use client'

import { useEffect, useRef, useState } from 'react'
import { PictureInPicture2 } from 'lucide-react'
import clsx from 'clsx'
import { drawFloatCard, FLOAT_CARD_HEIGHT, FLOAT_CARD_WIDTH, type FloatCard } from '@/lib/route/float-card'

/** Safari's own picture-in-picture calls, which the standard types leave out. */
type SafariVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean
  webkitSetPresentationMode?: (mode: string) => void
  webkitPresentationMode?: string
}

const FRAMES_PER_SECOND = 5
/** The card is redrawn this often even when nothing changed: a video with no new frames never starts on iOS. */
const REDRAW_MS = 500
const FAILED_SHOWN_MS = 6000

function canFloat(): boolean {
  if (typeof document === 'undefined') return false
  if (document.pictureInPictureEnabled) return true
  const probe = document.createElement('video') as SafariVideo
  return probe.webkitSupportsPresentationMode?.('picture-in-picture') === true
}

/**
 * A floating copy of the next instruction that stays on screen over other apps.
 *
 * Phones only float videos, so the widget is drawn on a canvas and played as
 * one. An experiment: whether GPS keeps running behind it is up to the phone.
 */
export function RunFloat({ card, className, ended = false }: {
  card: FloatCard
  className?: string
  /** The run is over. The card stays up with the result until the runner comes back to the page. */
  ended?: boolean
}) {
  const [supported] = useState(canFloat)
  const [floating, setFloating] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const latest = useRef(card)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const video = useRef<SafariVideo>(null)

  useEffect(() => {
    if (!canvas.current) {
      canvas.current = document.createElement('canvas')
      canvas.current.width = FLOAT_CARD_WIDTH
      canvas.current.height = FLOAT_CARD_HEIGHT
    }
    latest.current = card
    drawFloatCard(canvas.current, card)
  }, [card])

  // The video is made ready ahead of the tap. A phone only floats a video that
  // is already playing, and it must be asked within the tap itself.
  useEffect(() => {
    const player = video.current
    if (!supported || !player || !canvas.current) return
    const source = canvas.current
    player.srcObject = source.captureStream(FRAMES_PER_SECOND)
    void player.play().catch(() => undefined)
    const timer = window.setInterval(() => drawFloatCard(source, latest.current), REDRAW_MS)
    return () => {
      window.clearInterval(timer)
      player.srcObject = null
    }
  }, [supported])

  useEffect(() => {
    if (!failed) return
    const timer = window.setTimeout(() => setFailed(null), FAILED_SHOWN_MS)
    return () => window.clearTimeout(timer)
  }, [failed])

  useEffect(() => {
    const player = video.current
    if (!player) return
    const onEnter = () => setFloating(true)
    const onLeave = () => setFloating(false)
    const onSafari = () => setFloating(player.webkitPresentationMode === 'picture-in-picture')
    player.addEventListener('enterpictureinpicture', onEnter)
    player.addEventListener('leavepictureinpicture', onLeave)
    player.addEventListener('webkitpresentationmodechanged', onSafari)
    return () => {
      player.removeEventListener('enterpictureinpicture', onEnter)
      player.removeEventListener('leavepictureinpicture', onLeave)
      player.removeEventListener('webkitpresentationmodechanged', onSafari)
      if (document.pictureInPictureElement === player) void document.exitPictureInPicture().catch(() => undefined)
    }
  }, [])

  // Back on the page after the finish, the runner has the full finish screen: the card has done its job.
  useEffect(() => {
    if (!ended || !floating) return
    const close = () => {
      if (document.visibilityState !== 'visible') return
      if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => undefined)
      else video.current?.webkitSetPresentationMode?.('inline')
    }
    close()
    document.addEventListener('visibilitychange', close)
    return () => document.removeEventListener('visibilitychange', close)
  }, [ended, floating])

  if (!supported) return null

  const toggle = () => {
    const player = video.current
    if (!player) return
    setFailed(null)
    // Shown on screen because this is an experiment: the reason is what tells us why a phone refused.
    const refuse = (reason: unknown) => {
      setFloating(false)
      setFailed(reason instanceof Error ? reason.name : 'Refused')
    }
    try {
      if (floating) {
        if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(refuse)
        else player.webkitSetPresentationMode?.('inline')
        return
      }
      void player.play().catch(() => undefined)
      // Safari's own call first: on an iPhone it is the one that works for a live picture.
      if (player.webkitSupportsPresentationMode?.('picture-in-picture') && player.webkitSetPresentationMode) {
        player.webkitSetPresentationMode('picture-in-picture')
      } else if (player.requestPictureInPicture) {
        void player.requestPictureInPicture().catch(refuse)
      } else {
        refuse(null)
      }
    } catch (reason) {
      refuse(reason)
    }
  }

  return (
    <>
      {!ended && <button
        type='button'
        onClick={toggle}
        aria-pressed={floating}
        aria-label={floating ? 'Close the floating widget' : 'Float directions over other apps'}
        className={clsx(className, floating && 'text-stride-yellow-accent')}
      >
        <PictureInPicture2 size={20} aria-hidden='true' />
      </button>}
      {/* Must stay in the page and playing for the phone to float it. */}
      <video ref={video} muted playsInline aria-hidden='true' tabIndex={-1} className='pointer-events-none absolute left-0 top-0 size-px' />
      {failed && (
        <p role='status' className='absolute inset-x-3 top-16 z-30 rounded-md bg-copy-black px-3 py-2 text-sm text-white shadow-lg'>
          This browser would not float the directions ({failed}).
        </p>
      )}
    </>
  )
}
