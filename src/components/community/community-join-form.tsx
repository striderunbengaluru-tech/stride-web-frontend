'use client'

import { useActionState, useId, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { CircleCheck } from 'lucide-react'
import { submitCommunityApplicationAction, type CommunityApplyState } from '@/lib/actions/community-invite'
import type { CommunityApplicationField } from '@/lib/validations/community-invite'
import { PHONE_DIGITS } from '@/lib/utils/phone'

// Mirrors the Zod schema's limits for instant feedback; the server is the
// authority. Repeated rather than imported so zod stays out of this bundle.
const NAME_MAX = 80
const GOAL_MIN_WORDS = 21
const GOAL_MAX = 1000

const INITIAL_STATE: CommunityApplyState = { status: 'idle' }

export const COMMUNITY_RULES = [
  "Don't DM anyone from the community without their consent.",
  "Don't post any external links, running-related or otherwise, without the approval of the admin.",
  "Don't sell any goods or services in the community.",
  "Don't post content unrelated to running or fitness.",
] as const

const INPUT_CLASS =
  'w-full rounded-xl border bg-white/5 px-4 py-3 text-base text-white placeholder:text-white/30 transition-colors focus:bg-white/10 focus:outline-none focus:ring-2'

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

type FieldProps = {
  name: CommunityApplicationField
  label: string
  hint?: React.ReactNode
  error?: string
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string; className: string }) => React.ReactNode
}

function Field({ name, label, hint, error, children }: FieldProps) {
  const id = `${useId()}-${name}`
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined

  return (
    <div className='flex flex-col gap-1.5'>
      <label htmlFor={id} className='font-mono text-xs font-medium uppercase tracking-wide text-white/70'>
        {label}
      </label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': describedBy,
        className: clsx(
          INPUT_CLASS,
          error ? 'border-red-300 focus:ring-red-300/40' : 'border-white/15 focus:border-stride-yellow-accent/60 focus:ring-stride-yellow-accent/30',
        ),
      })}
      {hint && !error && <p id={`${id}-hint`} className='text-sm text-white/60'>{hint}</p>}
      {error && <p id={`${id}-error`} className='text-sm font-semibold text-red-300'>{error}</p>}
    </div>
  )
}

function SuccessMessage() {
  return (
    <div role='status' className='flex flex-col items-center gap-4 py-8 text-center'>
      <CircleCheck className='size-14 text-stride-yellow-accent' aria-hidden />
      <h2 className='font-libre text-2xl font-bold text-white'>Application received</h2>
      <p className='max-w-sm leading-relaxed text-white/80'>
        We will review your application soon. If it is shortlisted, you will receive an email in four days with a link to
        join the WhatsApp community.
      </p>
    </div>
  )
}

export function CommunityJoinForm() {
  const [state, formAction, pending] = useActionState(submitCommunityApplicationAction, INITIAL_STATE)
  const fieldErrors = state.status === 'error' ? state.fieldErrors : {}
  const values = state.status === 'error' ? state.values : undefined
  const [goalWords, setGoalWords] = useState(() => wordCount(values?.goal ?? ''))

  if (state.status === 'success') return <SuccessMessage />

  return (
    <form action={formAction} className='flex flex-col gap-5'>
      <Field name='fullName' label='Full name' error={fieldErrors.fullName}>
        {(props) => <input {...props} name='fullName' defaultValue={values?.fullName} autoComplete='name' required minLength={2} maxLength={NAME_MAX} placeholder='Your full name' />}
      </Field>
      <Field name='email' label='Email' hint='We send your WhatsApp invite here' error={fieldErrors.email}>
        {(props) => <input {...props} name='email' type='email' inputMode='email' autoComplete='email' autoCapitalize='none' spellCheck={false} required maxLength={254} defaultValue={values?.email} placeholder='you@example.com' />}
      </Field>
      <Field name='contactNumber' label='Contact number' hint={`${PHONE_DIGITS} digits, no country code`} error={fieldErrors.contactNumber}>
        {(props) => (
          <input
            {...props}
            name='contactNumber'
            defaultValue={values?.contactNumber}
            type='tel'
            inputMode='numeric'
            autoComplete='tel-national'
            required
            pattern={`\\d{${PHONE_DIGITS}}`}
            maxLength={PHONE_DIGITS}
            placeholder='98XXXXXXXX'
          />
        )}
      </Field>
      <Field name='instagram' label='Instagram handle' error={fieldErrors.instagram}>
        {(props) => <input {...props} name='instagram' defaultValue={values?.instagram} autoComplete='off' autoCapitalize='none' spellCheck={false} required maxLength={31} placeholder='@yourhandle' />}
      </Field>
      <Field
        name='goal'
        label='What goal will Stride Run Club help you achieve?'
        hint={<>More than 20 words · <span className={clsx(goalWords >= GOAL_MIN_WORDS && 'text-stride-yellow-accent')}>{goalWords} {goalWords === 1 ? 'word' : 'words'}</span></>}
        error={fieldErrors.goal}
      >
        {(props) => (
          <textarea
            {...props}
            name='goal'
            defaultValue={values?.goal}
            onChange={(e) => setGoalWords(wordCount(e.target.value))}
            required
            rows={5}
            maxLength={GOAL_MAX}
            placeholder='Your first 10K, running more consistently, finding running buddies... tell us in more than 20 words.'
            className={clsx(props.className, 'resize-y')}
          />
        )}
      </Field>

      <div className='flex flex-col gap-1.5'>
        <label className='flex cursor-pointer gap-3 rounded-xl border border-white/15 bg-white/5 p-4 text-sm leading-relaxed text-white/85'>
          <input
            type='checkbox'
            name='rulesAccepted'
            defaultChecked={values?.rulesAccepted}
            required
            aria-invalid={Boolean(fieldErrors.rulesAccepted)}
            className='mt-0.5 size-5 shrink-0 accent-stride-yellow-accent'
          />
          <span>
            I agree to adhere to the following WhatsApp community rules:
            <ol className='mt-2 list-decimal space-y-1 pl-5 text-white/75'>
              {COMMUNITY_RULES.map((rule) => <li key={rule}>{rule}</li>)}
            </ol>
            <span className='mt-2 block font-semibold text-white'>
              Violation of any rules will invite immediate removal from the community.
            </span>
          </span>
        </label>
        {fieldErrors.rulesAccepted && <p className='text-sm font-semibold text-red-300'>{fieldErrors.rulesAccepted}</p>}
      </div>

      {/* Honeypot: off-screen, unfocusable, unlabelled for people. */}
      <input type='text' name='company' tabIndex={-1} autoComplete='off' aria-hidden className='absolute -left-[9999px] size-px opacity-0' />

      {state.status === 'error' && (
        <p role='alert' className='rounded-xl border border-red-300/30 bg-red-300/10 px-4 py-3 text-sm font-semibold text-red-200'>{state.message}</p>
      )}

      <button
        type='submit'
        disabled={pending}
        className='mt-1 inline-flex min-h-12 items-center justify-center rounded-md bg-stride-yellow-accent px-8 font-semibold text-copy-black transition-colors hover:bg-stride-yellow-accent/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-stride-yellow-accent disabled:cursor-wait disabled:opacity-60'
      >
        {pending ? 'Sending…' : 'Apply to join'}
      </button>
      <p className='text-xs leading-relaxed text-white/60'>
        We use these details only to review your application and email you an invite to our WhatsApp community. See our{' '}
        <Link href='/privacy-policy' className='font-semibold text-white/80 underline underline-offset-2'>Privacy Policy</Link>.
      </p>
    </form>
  )
}
