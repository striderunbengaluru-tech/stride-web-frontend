'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { X } from 'lucide-react'
import { WhatsAppIcon } from './partner-with-us-button'
import { createClient } from '@/lib/supabase/client'

type Props = {
  open: boolean
  onClose: () => void
}

const NEXT_STEPS = [
  'Tell us who you are and where to find your brand.',
  'WhatsApp opens with your details already typed out.',
  'We reply with a package built for your brand, usually within a few hours.',
]

const COMMERCIAL_OPTIONS = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
] as const

const FIELD_LABEL = 'text-sm font-semibold text-white'
const FIELD_INPUT =
  'min-h-12 w-full rounded-md border border-white/30 bg-white/5 px-4 py-2 text-base text-white placeholder:text-white/40 transition-colors duration-150 focus:border-stride-yellow-accent focus:outline-none'

const subscribeNoop = () => () => {}

/** False during SSR and hydration, true after: the portal needs `document`. */
function useIsClient() {
  return useSyncExternalStore(subscribeNoop, () => true, () => false)
}

export default function PartnerFormModal({ open, onClose }: Props) {
  const mounted = useIsClient()
  const [name, setName] = useState('')
  const [instagram, setInstagram] = useState('')
  const [website, setWebsite] = useState('')
  const [commercial, setCommercial] = useState<'yes' | 'no' | ''>('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)

    // Log submission to Supabase — fire-and-forget so a failure never blocks WhatsApp redirect
    try {
      const supabase = createClient()
      await supabase.from('partnership_inquiries').insert({
        name,
        instagram,
        website,
        commercial: commercial || null,
      })
    } catch {
      // intentionally silent — logging is best-effort
    }

    const commercialText = commercial === 'yes' ? 'Yes' : commercial === 'no' ? 'No' : 'Not specified'
    const msg = encodeURIComponent(
      `Hi Stride Run Club! I'm interested in a brand partnership.\nName: ${name}\nInstagram: ${instagram}\nWebsite: ${website}\nCommercial arrangement: ${commercialText}`
    )
    window.open(`https://wa.me/918368877289?text=${msg}`, '_blank', 'noopener,noreferrer')
    setLoading(false)
    onClose()
  }

  if (!mounted) return null

  return createPortal(
    <div
      // Lenis (mounted on /partnerships) would otherwise scroll the page behind the modal.
      data-lenis-prevent
      className={clsx(
        'fixed inset-0 z-100 flex items-end justify-center transition-opacity duration-200 md:items-center md:p-6',
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <div className='absolute inset-0 bg-copy-black/80' onClick={onClose} />

      <div
        role='dialog'
        aria-modal='true'
        aria-labelledby='partner-form-title'
        className='relative z-10 grid max-h-[92svh] w-full max-w-4xl overflow-y-auto rounded-t-2xl bg-stride-purple-primary text-left md:grid-cols-[5fr_6fr] md:rounded-2xl'
      >
        <button
          type='button'
          onClick={onClose}
          aria-label='Close'
          className='absolute top-2 right-2 z-10 flex size-11 cursor-pointer items-center justify-center rounded-md text-copy-black transition-colors duration-150 hover:bg-copy-black/10 md:text-white md:hover:bg-white/10'
        >
          <X size={22} aria-hidden='true' />
        </button>

        <div className='flex flex-col justify-between gap-10 bg-stride-yellow-accent px-6 pt-8 pb-6 text-copy-black md:p-10'>
          <div>
            <h2
              id='partner-form-title'
              className='pr-10 font-libre text-3xl font-bold leading-[1.05] tracking-[-0.02em] md:pr-0 md:text-5xl'
            >
              Tell us about your brand.
            </h2>
            <p className='mt-3 text-base leading-relaxed md:mt-5 md:text-lg'>
              Four quick questions, then the conversation moves to WhatsApp.
            </p>
          </div>

          <ol className='hidden flex-col gap-4 border-t border-copy-black/25 pt-6 md:flex'>
            {NEXT_STEPS.map((step, i) => (
              <li key={step} className='flex gap-4 text-sm leading-snug'>
                <span className='font-libre text-lg font-bold leading-none'>{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        <form onSubmit={handleSubmit} className='flex flex-col gap-6 px-6 pt-8 pb-8 md:p-10 md:pt-14'>
          <div className='flex flex-col gap-2'>
            <label htmlFor='p-name' className={FIELD_LABEL}>
              Your name
            </label>
            <input
              id='p-name'
              type='text'
              autoComplete='name'
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='Rohan Sharma'
              required
              className={FIELD_INPUT}
            />
          </div>

          <div className='flex flex-col gap-2'>
            <label htmlFor='p-instagram' className={FIELD_LABEL}>
              Brand Instagram handle
            </label>
            <input
              id='p-instagram'
              type='text'
              autoCapitalize='none'
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              placeholder='@yourbrand'
              required
              className={FIELD_INPUT}
            />
          </div>

          <div className='flex flex-col gap-2'>
            <label htmlFor='p-website' className={FIELD_LABEL}>
              Website
            </label>
            <input
              id='p-website'
              type='url'
              inputMode='url'
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder='https://yourbrand.com'
              required
              className={FIELD_INPUT}
            />
          </div>

          <fieldset className='flex flex-col gap-3'>
            <legend className={clsx(FIELD_LABEL, 'mb-3')}>
              Are you looking for a commercial arrangement?
            </legend>
            <div className='grid grid-cols-2 gap-3'>
              {COMMERCIAL_OPTIONS.map(({ value, label }) => (
                <label
                  key={value}
                  className={clsx(
                    'flex min-h-12 cursor-pointer items-center justify-center rounded-md border text-base font-semibold transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-stride-yellow-accent',
                    commercial === value
                      ? 'border-white bg-white text-copy-black'
                      : 'border-white/30 text-white hover:border-white/70',
                  )}
                >
                  <input
                    type='radio'
                    name='p-commercial'
                    value={value}
                    checked={commercial === value}
                    onChange={() => setCommercial(value)}
                    className='sr-only'
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <button
            type='submit'
            disabled={loading}
            className='mt-1 inline-flex min-h-14 cursor-pointer items-center justify-center gap-2.5 rounded-md bg-stride-yellow-accent px-6 text-base font-bold text-copy-black transition-transform duration-150 ease-out hover:scale-[1.02] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:scale-100'
          >
            <WhatsAppIcon size={18} />
            {loading ? 'Opening WhatsApp…' : 'Continue on WhatsApp'}
          </button>
        </form>
      </div>
    </div>,
    document.body,
  )
}
