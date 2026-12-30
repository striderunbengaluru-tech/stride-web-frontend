'use client'

import { useFormStatus } from 'react-dom'
import { Spinner } from '@/components/ui/spinner'
import { HelpHint } from '@/components/ui/help-hint'

// Leaf controls shared by the admin forms (events, races). Pure presentation:
// nothing here closes over form state, so a form composes them freely and the
// pieces stay small enough to reason about on their own.

export type Status = 'DRAFT' | 'PUBLISHED' | 'CANCELLED'

// A hairline box on a barely-there surface. Focus is a brighter border plus a
// soft brand ring, so the field being typed in is the one thing that lights up.
export const inputBase =
  'bg-white/3 border border-white/12 rounded-md px-3 py-2 min-h-11 sm:min-h-9 text-white text-sm placeholder:text-white/25 hover:border-white/20 focus:outline-none focus:border-white/40 focus:ring-2 focus:ring-stride-yellow-accent/25 transition-colors w-full'

/** Input types that need the iOS overflow fix — see `.date-input-fix`. */
export const TEMPORAL_INPUT_TYPES = new Set(['date', 'datetime-local', 'time', 'month', 'week'])

export function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <button
      type='submit'
      disabled={pending}
      className='bg-stride-yellow-accent text-copy-black font-semibold px-4 rounded-md hover:bg-stride-yellow-accent/90 transition-colors text-sm min-h-11 sm:min-h-9 flex items-center gap-2 disabled:opacity-70 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60'
    >
      {pending && <Spinner />}
      {pending ? 'Saving…' : label}
    </button>
  )
}

export function Widget({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    // A titled panel: one hairline box, a header strip, then the fields. No
    // fill and no overflow clipping, so help popovers can leave the panel.
    <section className='rounded-lg border border-white/10'>
      <div className='flex items-center gap-2 border-b border-white/10 px-4 py-2.5'>
        <span className='inline-flex text-white/45' aria-hidden='true'>{icon}</span>
        <h2 className='font-figtree text-sm font-semibold text-white'>{title}</h2>
      </div>
      <div className='p-4'>{children}</div>
    </section>
  )
}

export function StatusPill({
  active, onClick, icon, label, tone,
}: { value: Status; active: boolean; onClick: () => void; icon: React.ReactNode; label: string; tone: 'green' | 'yellow' | 'red' }) {
  // The chosen status is a lighter surface with white text; only its icon
  // carries the colour, so three states don't read as three competing buttons.
  const iconTone =
    tone === 'green' ? 'text-emerald-400' : tone === 'yellow' ? 'text-stride-yellow-accent' : 'text-red-400'

  return (
    <button
      type='button'
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-2 rounded-md text-xs font-medium transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-stride-yellow-accent/40 ${
        active
          ? 'bg-white/10 border-white/30 text-white'
          : 'bg-transparent border-white/10 text-white/55 hover:border-white/20 hover:text-white'
      }`}
    >
      <span className={active ? iconTone : undefined}>{icon}</span>
      <span>{label}</span>
    </button>
  )
}

export type FieldProps = {
  icon?: React.ReactNode
  label: string
  name: string
  type?: string
  as?: 'input' | 'textarea'
  defaultValue?: string
  value?: string
  onChange?: (v: string) => void
  required?: boolean
  rows?: number
  placeholder?: string
  help?: string
  /** Id of a <datalist> offering suggestions for a text input. */
  list?: string
}

export function Field({ icon, label, name, type = 'text', as = 'input', defaultValue = '', value, onChange, required, rows, placeholder, help, list }: FieldProps) {
  const controlled = value !== undefined && onChange !== undefined
  return (
    <div className='flex flex-col gap-1.5 min-w-0'>
      <div className='flex items-center gap-1.5'>
        {icon && <span className='text-white/35'>{icon}</span>}
        <label className='text-white/70 text-[13px] font-medium'>
          {label}
          {required && <span className='text-stride-yellow-accent ml-0.5'>*</span>}
        </label>
        {help && <HelpHint text={help} />}
      </div>
      {as === 'textarea' ? (
        <textarea
          name={name}
          defaultValue={controlled ? undefined : defaultValue}
          value={controlled ? value : undefined}
          onChange={controlled ? e => onChange(e.target.value) : undefined}
          required={required}
          rows={rows ?? 3}
          placeholder={placeholder}
          className={inputBase}
        />
      ) : (
        <input
          type={type}
          name={name}
          list={list}
          defaultValue={controlled ? undefined : defaultValue}
          value={controlled ? value : undefined}
          onChange={controlled ? e => onChange(e.target.value) : undefined}
          required={required}
          placeholder={placeholder}
          // date-input-fix only for the temporal types: it sets
          // `appearance: none`, which on a number input would also strip the
          // spinner arrows the capacity and price fields rely on.
          className={`${inputBase} scheme-dark ${TEMPORAL_INPUT_TYPES.has(type) ? 'date-input-fix' : ''}`}
        />
      )}
    </div>
  )
}
