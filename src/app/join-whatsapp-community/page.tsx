import type { Metadata } from 'next'
import { CommunityJoinForm } from '@/components/community/community-join-form'

const TITLE = 'Join the Stride Run Club WhatsApp community'
const DESCRIPTION =
  'Apply to join the Stride Run Club WhatsApp community in Bengaluru. Shortlisted applicants get an email with the invite link within four days.'

export const metadata: Metadata = {
  title: { absolute: `${TITLE} - Bengaluru` },
  description: DESCRIPTION,
  alternates: { canonical: '/join-whatsapp-community' },
  openGraph: { type: 'website', locale: 'en_IN', url: '/join-whatsapp-community', title: TITLE, description: DESCRIPTION },
}

export default function JoinWhatsappCommunityPage() {
  return (
    <main className='bg-stride-purple-primary px-4 pb-24 pt-28 sm:px-6 sm:pt-32'>
      <div className='mx-auto flex max-w-xl flex-col gap-8'>
        <header className='text-center'>
          <h1 className='font-libre text-3xl font-bold leading-tight text-white sm:text-4xl'>
            Join Stride Run Club WhatsApp community
          </h1>
        </header>

        <section aria-label='Application form' className='rounded-xl border border-white/15 bg-white/10 p-5 backdrop-blur-md sm:p-8'>
          <CommunityJoinForm />
        </section>

        <p className='text-center text-sm leading-relaxed text-white/75'>
          We will review your application soon. You will receive an email in four days with a link to join the WhatsApp
          community if your application is shortlisted.
        </p>
      </div>
    </main>
  )
}
