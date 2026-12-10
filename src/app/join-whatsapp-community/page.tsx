import type { Metadata } from 'next'
import { CommunityJoinForm } from '@/components/community/community-join-form'
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from '@/lib/seo'

const TITLE = 'Join the Stride Run Club WhatsApp Community'
const DESCRIPTION =
  'Apply to join the Stride Run Club WhatsApp community in Bengaluru. Every run, event and experience is announced there first. Shortlisted applicants get their invite link by email.'

/** 2400x1260 JPEG (2x the OG size), built from the homepage OG's palette. JPEG because WhatsApp drops WebP previews. */
const OG_IMAGE = {
  url: 'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/whatsapp-community-og-v4.jpg',
  width: OG_IMAGE_WIDTH,
  height: OG_IMAGE_HEIGHT,
  alt: 'Stride Run Club logo above the words Join the WhatsApp Community.',
  type: 'image/jpeg',
}

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/join-whatsapp-community' },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    siteName: 'Stride Run Club',
    url: '/join-whatsapp-community',
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: OG_IMAGE.url, alt: OG_IMAGE.alt }],
  },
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
