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
export function RunFloat({ card, className }: { card: FloatCard; className?: string }) {
  const [supported] = useState(canFloat)
  const [floating, setFloating] = useState(false)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const video = useRef<SafariVideo>(null)

  useEffect(() => {
    if (!canvas.current) {
      canvas.current = document.createElement('canvas')
      canvas.current.width = FLOAT_CARD_WIDTH
      canvas.current.height = FLOAT_CARD_HEIGHT
    }
    drawFloatCard(canvas.current, card)
  }, [card])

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

  if (!supported) return null

  const toggle = async () => {
    const player = video.current
    if (!player || !canvas.current) return
    try {
      if (floating) {
        if (document.pictureInPictureElement) await document.exitPictureInPicture()
        else player.webkitSetPresentationMode?.('inline')
        return
      }
      player.srcObject ??= canvas.current.captureStream(FRAMES_PER_SECOND)
      await player.play()
      if (player.requestPictureInPicture) await player.requestPictureInPicture()
      else player.webkitSetPresentationMode?.('picture-in-picture')
    } catch {
      // The phone refused. Navigation carries on in the page as before.
      setFloating(false)
    }
  }

  return (
    <>
      <button
        type='button'
        onClick={() => void toggle()}
        aria-pressed={floating}
        aria-label={floating ? 'Close the floating widget' : 'Float directions over other apps'}
        className={clsx(className, floating && 'text-stride-yellow-accent')}
      >
        <PictureInPicture2 size={20} aria-hidden='true' />
      </button>
      {/* Must stay in the page and playing for the phone to float it. */}
      <video ref={video} muted playsInline aria-hidden='true' tabIndex={-1} className='pointer-events-none absolute left-0 top-0 size-px opacity-0' />
    </>
  )
}
