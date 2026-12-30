'use client'

import { useActionState, useId } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { joinSelectWaitlistAction, type SelectWaitlistState } from '@/lib/actions/stride-select'
import type { SelectWaitlistField } from '@/lib/validations/stride-select'
import { PHONE_DIGITS } from '@/lib/utils/phone'
import { SELECT_SCRIPT } from './select-script'

// Mirrors the Zod schema's limits for instant feedback; the server is the
// authority. Repeated rather than imported so zod stays out of this bundle.
const NAME_MAX = 80
const REASON_MIN = 10
const REASON_MAX = 500

const INITIAL_STATE: SelectWaitlistState = { status: 'idle' }

type ControlProps = {
  id: string
  'aria-invalid': boolean
  'aria-describedby'?: string
  className: string
}

type FieldProps = {
  name: SelectWaitlistField
  label: string
  hint?: string
  error?: string
  children: (props: ControlProps) => React.ReactNode
}

function Field({ name, label, hint, error, children }: FieldProps) {
  const id = `${useId()}-${name}`

  return (
    <div>
      <label htmlFor={id} className='mb-3 block text-sm font-semibold text-white/80'>
        {label}
      </label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined,
        className: clsx(
          'w-full border-b bg-transparent px-0 py-3 text-lg text-white placeholder:text-white/35 focus:outline-none',
          error ? 'border-red-400' : 'border-white/30 focus:border-select-gold',
        ),
      })}
      {hint && !error && (
        <p id={`${id}-hint`} className='mt-2 text-sm text-white/60'>
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className='mt-2 text-sm font-semibold text-red-300'>
          {error}
        </p>
      )}
    </div>
  )
}

export default function SelectWaitlistForm() {
  const [state, formAction, pending] = useActionState(joinSelectWaitlistAction, INITIAL_STATE)
  const fieldErrors = state.status === 'error' ? state.fieldErrors : {}
  const values = state.status === 'error' ? state.values : undefined

  if (state.status === 'success') {
    return (
      <div role='status' className='flex flex-col items-start gap-5 border-t border-select-gold/60 pt-8'>
        <h3 className='font-libre text-3xl leading-tight text-white md:text-4xl'>
          You are on the waitlist.
        </h3>
        <p className='max-w-md text-lg leading-relaxed text-white/80'>
          We will write to you at the email you gave us. Until then, the best thing you can do is
          keep running with us.
        </p>
        <Link
          href='/events'
          className='inline-flex min-h-11 items-center text-base font-semibold text-select-gold-light underline underline-offset-4 hover:text-white'
        >
          See upcoming runs
        </Link>
      </div>
    )
  }

  return (
    <form action={formAction} className='flex flex-col gap-9 text-left'>
      <Field name='fullName' label='Full name' error={fieldErrors.fullName}>
        {(props) => (
          <input
            {...props}
            name='fullName'
            autoComplete='name'
            required
            minLength={2}
            maxLength={NAME_MAX}
            defaultValue={values?.fullName}
            placeholder='Your full name'
          />
        )}
      </Field>
      <Field name='email' label='Email' error={fieldErrors.email}>
        {(props) => (
          <input
            {...props}
            name='email'
            type='email'
            inputMode='email'
            autoComplete='email'
            autoCapitalize='none'
            spellCheck={false}
            required
            maxLength={254}
            defaultValue={values?.email}
            placeholder='you@example.com'
          />
        )}
      </Field>
      <Field
        name='phone'
        label='Phone number'
        hint={`${PHONE_DIGITS} digits, no country code`}
        error={fieldErrors.phone}
      >
        {(props) => (
          <input
            {...props}
            name='phone'
            type='tel'
            inputMode='numeric'
            autoComplete='tel-national'
            required
            pattern={`\\d{${PHONE_DIGITS}}`}
            maxLength={PHONE_DIGITS}
            defaultValue={values?.phone}
            placeholder='98XXXXXXXX'
          />
        )}
      </Field>
      <Field name='instagram' label='Instagram ID' error={fieldErrors.instagram}>
        {(props) => (
          <input
            {...props}
            name='instagram'
            autoComplete='off'
            autoCapitalize='none'
            spellCheck={false}
            required
            maxLength={31}
            defaultValue={values?.instagram}
            placeholder='@yourhandle'
          />
        )}
      </Field>
      <Field name='reason' label='Why do you want to join?' error={fieldErrors.reason}>
        {(props) => (
          <textarea
            {...props}
            name='reason'
            required
            rows={3}
            minLength={REASON_MIN}
            maxLength={REASON_MAX}
            defaultValue={values?.reason}
            placeholder='Tell us in a few lines.'
            className={clsx(props.className, 'resize-y')}
          />
        )}
      </Field>

      {/* Honeypot: off-screen, unfocusable, unlabelled for people. */}
      <input
        type='text'
        name='company'
        tabIndex={-1}
        autoComplete='off'
        aria-hidden
        className='absolute -left-[9999px] size-px opacity-0'
      />

      {state.status === 'error' && (
        <p role='alert' className='border-l-2 border-red-400 pl-4 text-sm font-semibold text-red-300'>
          {state.message}
        </p>
      )}

      <button
        type='submit'
        disabled={pending}
        className='inline-flex min-h-14 items-center justify-center bg-select-gold px-10 text-base font-bold text-copy-black transition-transform duration-150 ease-out hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-select-gold-light active:scale-[0.98] disabled:cursor-wait disabled:opacity-60'
      >
        {pending ? 'Sending…' : 'Join the waitlist'}
      </button>
      <p className='text-sm leading-relaxed text-white/60'>
        We use these details only to review your request and to write to you about Stride <span className={SELECT_SCRIPT}>Select</span>.
        See our{' '}
        <Link href='/privacy-policy' className='font-semibold text-white/80 underline underline-offset-2'>
          Privacy Policy
        </Link>
        .
      </p>
    </form>
  )
}
