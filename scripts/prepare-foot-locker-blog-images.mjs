// One-off: convert the Run With Foot Locker photos (Fujifilm JPEGs, 7728x5152,
// ~20 MB each) to WebP and upload them to `images/blogs/` with a 1-year
// immutable cache header. Same contract as `prepare-kyro-blog-images.mjs`.
//
// Run:  node --env-file=.env.local scripts/prepare-foot-locker-blog-images.mjs [sourceDir]
// Needs: NEXT_PUBLIC_SUPABASE_URL, STRIDE_SUPABASE_SERVICE_ROLE_KEY
// sourceDir defaults to ~/Downloads/foot-locker-blog and must hold the DSCF files below.

import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_KEY = process.env.STRIDE_SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or STRIDE_SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const BUCKET = 'stride-assets'
const DIR = 'images/blogs'
const CACHE_CONTROL = '31536000' // 1 year
const SOURCE_DIR = resolve(process.argv[2] ?? join(homedir(), 'Downloads', 'foot-locker-blog'))

// [source file, destination name], in the order they appear in the post.
// Longest side capped at 1200px and converted to WebP q82.
const CONTENT_IMAGES = [
  ['DSCF1602.jpg', 'blog-foot-locker-cover.webp'], // header: cheering selfie under the Run With Foot Locker board
  ['DSCF1645.jpg', 'blog-foot-locker-1.webp'], // group photo in the store
  ['DSCF0655.jpg', 'blog-foot-locker-2.webp'], // check-in desk
  ['DSCF0800.jpg', 'blog-foot-locker-3.webp'], // atrium warm-up from above
  ['DSCF0842.jpg', 'blog-foot-locker-4.webp'], // icebreakers
  ['DSCF0917.jpg', 'blog-foot-locker-5.webp'], // flag-off
  ['DSCF0974.jpg', 'blog-foot-locker-6.webp'], // on the loop
  ['DSCF1194.jpg', 'blog-foot-locker-7.webp'], // Fast&Up hydration
  ['DSCF1486.jpg', 'blog-foot-locker-8.webp'], // plank challenge
  ['DSCF1515.jpg', 'blog-foot-locker-9.webp'], // Ministry of Oats counter
  ['DSCF1597.jpg', 'blog-foot-locker-10.webp'], // dance party
]

// The OG card is a fixed 1200x630 cover crop of the header shot.
const OG_SOURCE = 'DSCF1602.jpg'
const OG_NAME = 'blog-foot-locker-og.webp'

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`

async function upload(name, buf) {
  const { error } = await admin.storage.from(BUCKET).upload(`${DIR}/${name}`, buf, {
    contentType: 'image/webp',
    upsert: true,
    cacheControl: CACHE_CONTROL,
  })
  if (error) throw error
}

async function processContentImage([file, name]) {
  const src = await readFile(join(SOURCE_DIR, file))
  const out = await sharp(src)
    .rotate() // honor EXIF orientation before stripping metadata
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, effort: 5 })
    .toBuffer()
  const meta = await sharp(out).metadata()
  await upload(name, out)
  console.log(`✓ ${file} (${kb(src.length)}) → ${name} (${kb(out.length)}) ${meta.width}x${meta.height}`)
}

async function processOgImage() {
  const src = await readFile(join(SOURCE_DIR, OG_SOURCE))
  const out = await sharp(src)
    .rotate()
    .resize({ width: 1200, height: 630, fit: 'cover' })
    .webp({ quality: 80 })
    .toBuffer()
  await upload(OG_NAME, out)
  console.log(`✓ ${OG_SOURCE} (${kb(src.length)}) → ${OG_NAME} (${kb(out.length)}) 1200x630`)
}

async function main() {
  for (const entry of CONTENT_IMAGES) await processContentImage(entry)
  await processOgImage()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
