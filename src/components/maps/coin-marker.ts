import { MARKER_SCALE_CLASS } from '@/components/maps/flat-map'

/** Browser path of the sound played when a coin is collected. */
export const COIN_SOUND_URL = '/sounds/coin.mp3'
/** The club's coin: Ducky mid-stride on gold. */
export const COIN_IMAGE_URL = '/assets/images/ducky-coin.webp'

/**
 * A coin for the map. Map markers are plain DOM nodes handed to the map
 * library, outside React. The map library positions the outer node, so the
 * coin itself is an inner node that is free to animate.
 */
const COIN_SIZES = { xs: 'size-6', sm: 'size-9' } as const

export function coinElement(size: keyof typeof COIN_SIZES, label: string): { element: HTMLDivElement; face: HTMLImageElement } {
  const element = document.createElement('div')
  element.setAttribute('aria-label', label)
  const face = document.createElement('img')
  face.src = COIN_IMAGE_URL
  // The marker itself carries the label.
  face.alt = ''
  face.draggable = false
  face.className = `block select-none drop-shadow-md ${MARKER_SCALE_CLASS} ${COIN_SIZES[size]}`
  element.append(face)
  return { element, face }
}
