// Picks the most natural-sounding voice a phone already has for spoken
// directions. Browsers list many voices for one language and default to an
// old, robotic one; the newer neural voices sit in the same list under names
// that say so ("Natural", "Enhanced", "Premium", "Siri", "Google").

/** The part of a browser voice this module reads. */
export type VoiceInfo = { name: string; lang: string }

const QUALITY_MARKERS: [RegExp, number][] = [
  [/natural|neural/i, 50],
  [/premium/i, 45],
  [/enhanced/i, 40],
  [/siri/i, 35],
  [/google/i, 25],
  [/compact|eloquence|espeak/i, -40],
]

// Apple's novelty and legacy voices, which are listed as English.
const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i

// Indian English first (place names sound right), then the closest accents.
const LANGUAGE_SCORES: Record<string, number> = { 'en-in': 30, 'en-gb': 20, 'en-au': 15, 'en-us': 15 }
const OTHER_ENGLISH_SCORE = 10

function scoreVoice(voice: VoiceInfo): number {
  const lang = voice.lang.replace('_', '-').toLowerCase()
  if (!lang.startsWith('en')) return Number.NEGATIVE_INFINITY
  if (NOVELTY.test(voice.name)) return Number.NEGATIVE_INFINITY
  const quality = QUALITY_MARKERS.reduce((sum, [marker, points]) => sum + (marker.test(voice.name) ? points : 0), 0)
  return (LANGUAGE_SCORES[lang] ?? OTHER_ENGLISH_SCORE) + quality
}

/** The best English voice in the list, or null when there is none to prefer. */
export function pickVoice<V extends VoiceInfo>(voices: readonly V[]): V | null {
  let best: V | null = null
  let bestScore = Number.NEGATIVE_INFINITY
  for (const voice of voices) {
    const score = scoreVoice(voice)
    if (score > bestScore) {
      best = voice
      bestScore = score
    }
  }
  return best
}
