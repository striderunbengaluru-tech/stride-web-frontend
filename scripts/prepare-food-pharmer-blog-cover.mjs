// One-off: the Food Pharmer post used its 4:5 event poster as the blog cover,
// and the 16:9 blog cards centre-cropped it, cutting Revant's face off. This cuts
// a landscape cover (16:9) and an OG card (1200x630) from the top of the poster
// so the face, the "FOOD PHARMER" T-shirt and both logos stay in frame.
//
// Run:  node --env-file=.env.local scripts/prepare-food-pharmer-blog-cover.mjs [--preview <dir>]
// --preview writes the crops to <dir> instead of uploading them.
// Needs (upload only): NEXT_PUBLIC_SUPABASE_URL, STRIDE_SUPABASE_SERVICE_ROLE_KEY

import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'

const BUCKET = 'stride-assets'
const DIR = 'images/blogs'
const CACHE_CONTROL = '31536000' // 1 year
const POSTER_URL =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/events/run-with-food-pharmer-join-the-waitlist-msifweiy.webp'

// Each crop spans the full poster width; `top` is the share of the poster's
// height to skip so the crop starts just above Revant's hair.
const CROPS = [
  { name: 'blog-food-pharmer-cover.webp', width: 1200, height: 675, top: 0.04, quality: 82 },
  { name: 'blog-food-pharmer-og.webp', width: 1200, height: 630, top: 0.05, quality: 80 },
]

const previewIndex = process.argv.indexOf('--preview')
const PREVIEW_DIR = previewIndex === -1 ? null : resolve(process.argv[previewIndex + 1] ?? '.')

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`

async function fetchPoster() {
  const res = await fetch(POSTER_URL)
  if (!res.ok) throw new Error(`Poster fetch failed: ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

async function cropFrom(poster, { width, height, top, quality }) {
  const { width: pw, height: ph } = await sharp(poster).metadata()
  const cropHeight = Math.round((pw * height) / width)
  const cropTop = Math.min(Math.round(ph * top), ph - cropHeight)
  return sharp(poster)
    .extract({ left: 0, top: cropTop, width: pw, height: cropHeight })
    .resize({ width, height })
    .webp({ quality, effort: 5 })
    .toBuffer()
}

async function main() {
  const poster = await fetchPoster()
  const admin = PREVIEW_DIR ? null : uploadClient()
  if (PREVIEW_DIR) await mkdir(PREVIEW_DIR, { recursive: true })

  for (const crop of CROPS) {
    const out = await cropFrom(poster, crop)
    if (PREVIEW_DIR) {
      await writeFile(join(PREVIEW_DIR, crop.name), out)
    } else {
      const { error } = await admin.storage.from(BUCKET).upload(`${DIR}/${crop.name}`, out, {
        contentType: 'image/webp',
        upsert: true,
        cacheControl: CACHE_CONTROL,
      })
      if (error) throw error
    }
    console.log(`✓ ${crop.name} (${kb(out.length)}) ${crop.width}x${crop.height}${PREVIEW_DIR ? ' [preview]' : ''}`)
  }
}

function uploadClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.STRIDE_SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or STRIDE_SUPABASE_SERVICE_ROLE_KEY')
    process.exit(1)
  }
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
