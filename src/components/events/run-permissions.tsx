'use client'

import { useEffect, useId, useState } from 'react'
import { Check, Compass, Info, MapPin, Navigation, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'

/** Where the browser stands on one permission. */
export type Access = 'allowed' | 'ask' | 'blocked' | 'unavailable'

type MotionAsk = () => Promise<PermissionState>

/** iPhones only share the compass after a tap on a button; other phones share it freely. */
function motionAsk(): MotionAsk | null {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return null
  const ask = (DeviceOrientationEvent as unknown as { requestPermission?: MotionAsk }).requestPermission
  return typeof ask === 'function' ? ask.bind(DeviceOrientationEvent) : null
}

const FROM_BROWSER: Record<PermissionState, Access> = { granted: 'allowed', prompt: 'ask', denied: 'blocked' }

/**
 * What the browser currently says about location, kept up to date when the
 * runner changes it in the browser's own settings. Reading it never prompts.
 */
export function useLocationAccess(): [Access, (access: Access) => void] {
  const [access, setAccess] = useState<Access>('ask')

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      // Deferred a tick: the first paint must match on every device.
      const timer = window.setTimeout(() => setAccess('unavailable'), 0)
      return () => window.clearTimeout(timer)
    }
    let live = true
    let status: PermissionStatus | null = null
    const read = () => { if (live && status) setAccess(FROM_BROWSER[status.state]) }
    // Some browsers cannot answer without asking; those stay on "ask".
    navigator.permissions?.query({ name: 'geolocation' })
      .then(result => {
        status = result
        read()
        result.addEventListener('change', read)
      })
      .catch(() => undefined)
    return () => {
      live = false
      status?.removeEventListener('change', read)
    }
  }, [])

  return [access, setAccess]
}

const QUIET_BUTTON = 'inline-flex min-h-11 items-center justify-center rounded-md border border-white/20 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10'
const PRIMARY_BUTTON = 'mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-stride-yellow-accent text-base font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/40'

const STATUS: Partial<Record<Access, { label: string; tone: string }>> = {
  allowed: { label: 'Allowed', tone: 'text-emerald-300' },
  blocked: { label: 'Blocked', tone: 'text-red-300' },
  unavailable: { label: 'Not on this phone', tone: 'text-white/50' },
}

/** One permission: what it is, what it is for, and where it stands. The explanation opens under the row. */
function PermissionRow({ icon: Icon, name, helper, tip, access, onAllow }: {
  icon: LucideIcon
  name: string
  helper: string
  tip: string
  access: Access
  /** Left out for a permission the main button asks for. */
  onAllow?: () => void
}) {
  const [tipOpen, setTipOpen] = useState(false)
  const tipId = useId()
  const status = STATUS[access]
  return (
    <li className='py-2.5'>
      <div className='flex items-center gap-3'>
        <Icon size={20} className='shrink-0 text-white/70' aria-hidden='true' />
        <div className='min-w-0 flex-1'>
          <p className='text-sm font-semibold text-white'>{name}</p>
          <p className='text-xs text-white/60 line-clamp-2'>{helper}</p>
        </div>
        <button
          type='button'
          aria-label={`Why Stride asks for ${name.toLowerCase()}`}
          aria-expanded={tipOpen}
          aria-describedby={tipOpen ? tipId : undefined}
          onClick={() => setTipOpen(open => !open)}
          className='flex size-11 shrink-0 items-center justify-center rounded-md text-white/45 transition-colors hover:text-white'
        >
          <Info size={16} aria-hidden='true' />
        </button>
        {status && (
          <span className={clsx('inline-flex items-center gap-1 text-sm font-semibold', status.tone)}>
            {access === 'allowed' && <Check size={15} strokeWidth={3} aria-hidden='true' />}{status.label}
          </span>
        )}
        {access === 'ask' && onAllow && <button type='button' onClick={onAllow} className={QUIET_BUTTON}>Allow</button>}
      </div>
      {tipOpen && <p id={tipId} role='tooltip' className='mt-1 pl-8 text-xs leading-relaxed text-white/70'>{tip}</p>}
    </li>
  )
}

/**
 * The step between "Start navigation" and the run: the runner allows what
 * navigation needs, and only then can go on. Location is needed, and the one
 * main button asks for it and then starts the run. The compass is a nicety
 * and never holds the run up.
 */
export function RunPermissions({ location, onLocationChange, onContinue, onCancel }: {
  location: Access
  onLocationChange: (access: Access) => void
  onContinue: () => void
  onCancel: () => void
}) {
  // Read once: whether this phone asks before sharing its compass.
  const [compassAsk] = useState(motionAsk)
  const [compass, setCompass] = useState<Access>('ask')
  const [checking, setChecking] = useState(false)

  const askLocation = () => {
    setChecking(true)
    // Asking for one position is what makes the browser show its own prompt.
    navigator.geolocation.getCurrentPosition(
      () => { setChecking(false); onLocationChange('allowed') },
      failure => {
        setChecking(false)
        // No signal yet is not a refusal: the permission itself was given.
        onLocationChange(failure.code === failure.PERMISSION_DENIED ? 'blocked' : 'allowed')
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    )
  }

  const askCompass = () => {
    compassAsk?.()
      .then(answer => setCompass(answer === 'granted' ? 'allowed' : 'blocked'))
      .catch(() => setCompass('blocked'))
  }

  const ready = location === 'allowed'

  return (
    <div>
      <p className='font-figtree text-lg font-bold leading-tight text-white'>Before you start</p>
      <p className='mt-0.5 text-sm text-white/60'>Your location is never sent to our servers.</p>

      <ul className='mt-2 divide-y divide-white/10'>
        <PermissionRow
          icon={MapPin}
          name='Location'
          helper={checking ? 'Answer the prompt from your browser.' : location === 'ask' ? 'Needed. Places you on the route.' : 'Places you on the route.'}
          tip='Your browser will ask to share your location. Choose Allow. Stride reads it only while this page is open, to place you on the route and count your distance. It is never saved or sent anywhere.'
          access={location}
        />
        {compassAsk && (
          <PermissionRow
            icon={Compass}
            name='Compass'
            helper='Optional. Rotates the map.'
            tip='Your phone will ask for motion and orientation access. With it, the map shows which way you are facing. Without it, navigation still works and the map follows your direction of travel.'
            access={compass}
            onAllow={askCompass}
          />
        )}
      </ul>

      {location === 'blocked' && (
        <p role='alert' className='mt-1 text-xs leading-relaxed text-red-200'>
          Location is blocked for this site, so the browser will not ask again. Tap the icon beside the web address,
          open site settings and set Location to Allow. This screen updates by itself.
        </p>
      )}
      {location === 'unavailable' && (
        <p role='alert' className='mt-1 text-xs leading-relaxed text-red-200'>
          This browser cannot share a location, so navigation cannot run here. Try Chrome or Safari on your phone.
        </p>
      )}

      {ready ? (
        <button type='button' onClick={onContinue} className={PRIMARY_BUTTON}>
          <Navigation size={18} aria-hidden='true' />Start navigation
        </button>
      ) : (
        <button type='button' onClick={askLocation} disabled={location !== 'ask' || checking} className={PRIMARY_BUTTON}>
          <MapPin size={18} aria-hidden='true' />{checking ? 'Waiting for your answer' : 'Allow location'}
        </button>
      )}
      <button type='button' onClick={onCancel} className='mt-1 inline-flex min-h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-white/70 transition-colors hover:text-white'>
        Not now
      </button>
    </div>
  )
}
