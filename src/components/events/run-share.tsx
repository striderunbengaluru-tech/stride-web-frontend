'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, Share2 } from 'lucide-react'
import clsx from 'clsx'
import {
  drawShareCard, SHARE_LOGO_URL, SHARE_TEMPLATES, type ShareCardData, type ShareTemplate,
} from '@/lib/route/share-card'

const FILE_NAME = 'stride-run.png'
const COPIED_SHOWN_MS = 2000
const ACTION = 'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors'
const PRIMARY = 'bg-stride-yellow-accent text-copy-black hover:bg-stride-yellow-accent/90'
const SECONDARY = 'border border-white/20 text-white hover:bg-white/8'
/** How much of a card must be in view for it to count as the one picked. */
const PICKED_RATIO = 0.8
/** The chequered backdrop image editors use for "nothing here". It is not part of the saved image. */
const CHECKER = 'bg-neutral-700 bg-[repeating-conic-gradient(var(--color-neutral-600)_0_25%,transparent_0_50%)] bg-size-[20px_20px]'

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
}

/** Loads a picture for painting on a canvas; resolves null when it cannot be used. */
function loadImage(url: string, crossOrigin: boolean): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const image = new window.Image()
    // Without this a picture from another host would lock the canvas against saving.
    if (crossOrigin) image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = url
  })
}

/**
 * The finished run as a picture to share. The runner swipes through the
 * styles; each is painted on this phone, so nothing about the run is uploaded.
 */
export function RunShare({ data, posterUrl = null }: { data: ShareCardData; posterUrl?: string | null }) {
  const canvases = useRef<Partial<Record<ShareTemplate, HTMLCanvasElement | null>>>({})
  const cards = useRef<Partial<Record<ShareTemplate, HTMLButtonElement | null>>>({})
  const strip = useRef<HTMLDivElement>(null)
  const [posterFailed, setPosterFailed] = useState(false)
  const templates = useMemo(
    () => SHARE_TEMPLATES.filter(t => t.key !== 'event' || (posterUrl !== null && !posterFailed)),
    [posterUrl, posterFailed],
  )
  const [picked, setPicked] = useState<ShareTemplate>(templates[0].key)
  const [note, setNote] = useState<string | null>(null)
  // This component only ever renders in the browser, after a run.
  const [copied, setCopied] = useState(false)
  const [canCopyImage] = useState(() => typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined')
  const [canShareFiles] = useState(() => (
    typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [new File([], FILE_NAME, { type: 'image/png' })] })
  ))
  const current = templates.find(t => t.key === picked) ?? templates[0]

  useEffect(() => {
    let cancelled = false
    const body = getComputedStyle(document.body)
    const fonts = { family: body.fontFamily, mono: `${body.getPropertyValue('--font-geist-mono') || 'ui-monospace'}, monospace` }
    const assets = { logo: null as HTMLImageElement | null, poster: null as HTMLImageElement | null, fonts }
    const paint = () => {
      if (cancelled) return
      for (const { key } of templates) {
        const canvas = canvases.current[key]
        if (canvas) drawShareCard(canvas, key, data, assets)
      }
    }
    // Painted at once, then again as each picture arrives.
    paint()
    void loadImage(SHARE_LOGO_URL, false).then(logo => { assets.logo = logo; paint() })
    if (posterUrl) {
      void loadImage(posterUrl, true).then(poster => {
        if (cancelled) return
        if (!poster) { setPosterFailed(true); return }
        assets.poster = poster
        paint()
      })
    }
    return () => { cancelled = true }
  }, [data, posterUrl, templates])

  // The card resting in the middle of the strip is the one picked.
  useEffect(() => {
    const root = strip.current
    if (!root) return
    const observer = new IntersectionObserver(entries => {
      const centred = entries.find(entry => entry.intersectionRatio >= PICKED_RATIO)
      const key = centred?.target.getAttribute('data-template') as ShareTemplate | null | undefined
      if (key) setPicked(key)
    }, { root, threshold: PICKED_RATIO })
    for (const { key } of templates) {
      const card = cards.current[key]
      if (card) observer.observe(card)
    }
    return () => observer.disconnect()
  }, [templates])

  const show = (key: ShareTemplate) => {
    setPicked(key)
    cards.current[key]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }

  const picture = async (): Promise<File | null> => {
    const canvas = canvases.current[current.key]
    try {
      const blob = canvas ? await toBlob(canvas) : null
      return blob ? new File([blob], FILE_NAME, { type: 'image/png' }) : null
    } catch {
      setNote('This style could not be saved. Pick another one.')
      return null
    }
  }

  const share = async () => {
    const file = await picture()
    if (!file) return
    try {
      // The picture alone. With a title alongside, a phone's Copy takes the words and leaves the picture.
      await navigator.share({ files: [file] })
    } catch {
      // The runner closed the share sheet: nothing to report.
    }
  }

  /** Puts the picture itself on the clipboard, ready to paste into a chat or a story. */
  const copy = async () => {
    const canvas = canvases.current[current.key]
    if (!canvas) return
    try {
      // Safari only allows this when the picture is promised inside the tap, not fetched first.
      const image = toBlob(canvas).then(blob => blob ?? Promise.reject(new Error('No image')))
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
      setNote(null)
      setCopied(true)
      window.setTimeout(() => setCopied(false), COPIED_SHOWN_MS)
    } catch {
      setNote('This browser could not copy the image. Use Save.')
    }
  }

  const download = async () => {
    const file = await picture()
    if (!file) return
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = FILE_NAME
    link.click()
    URL.revokeObjectURL(url)
    setNote('Saved to your downloads.')
  }

  return (
    <section aria-label='Share your run'>
      <div ref={strip} className='-mx-3.5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-[19%] py-1 [scrollbar-width:none]'>
        {templates.map(({ key, label, clear }) => (
          <button
            key={key}
            ref={node => { cards.current[key] = node }}
            type='button'
            data-template={key}
            aria-pressed={picked === key}
            aria-label={label}
            onClick={() => show(key)}
            className={clsx(
              'w-[62%] shrink-0 snap-center overflow-hidden rounded-lg transition-[opacity,transform] duration-200',
              picked === key ? 'ring-2 ring-stride-yellow-accent' : 'scale-95 opacity-50',
            )}
          >
            {/* The chequered backdrop says the card is see-through; it is not part of the saved image. */}
            <canvas
              ref={node => { canvases.current[key] = node }}
              aria-hidden='true'
              className={clsx('block aspect-4/5 w-full', clear && CHECKER)}
            />
          </button>
        ))}
      </div>

      <div className='mt-2 text-center'>
        <p className='text-sm font-semibold text-white'>{current.label}</p>
        <p className='text-xs text-white/55 line-clamp-1'>{current.note}</p>
      </div>
      <div className='mt-1.5 flex justify-center gap-1.5' aria-hidden='true'>
        {templates.map(({ key }) => (
          <span key={key} className={clsx('h-1.5 rounded-full transition-all', picked === key ? 'w-4 bg-stride-yellow-accent' : 'w-1.5 bg-white/25')} />
        ))}
      </div>

      <div className='mt-3 flex gap-2'>
        {canShareFiles && (
          <button type='button' onClick={share} className={clsx(ACTION, PRIMARY)}>
            <Share2 size={16} aria-hidden='true' />Share
          </button>
        )}
        {canCopyImage && (
          <button type='button' onClick={copy} className={clsx(ACTION, SECONDARY)}>
            {copied ? <Check size={16} aria-hidden='true' /> : <Copy size={16} aria-hidden='true' />}
            <span aria-live='polite'>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        )}
        <button type='button' onClick={download} className={clsx(ACTION, canShareFiles || canCopyImage ? SECONDARY : PRIMARY)}>
          <Download size={16} aria-hidden='true' />Save
        </button>
      </div>
      {note && <p role='status' className='mt-1.5 text-center text-xs text-white/60'>{note}</p>}
    </section>
  )
}
