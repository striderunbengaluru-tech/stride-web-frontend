// One-off teardown for the retired Strava integration. Run it BEFORE the
// supabase-migrations/2027-01-02-drop-strava-integration.sql migration: the
// tokens it needs live in the tables that migration drops.
//
// What it does:
//   1. For every row in strava_connections: asks Strava to deauthorise Stride
//      for that athlete, then deletes the member's synced runs and the
//      connection row. Stride then no longer appears under the member's
//      Strava "My Apps".
//   2. Deletes the app's webhook (push) subscription, so Strava stops calling
//      /api/webhooks/strava.
//
// Dry run (lists what would happen, changes nothing):
//   node --env-file=.env.local scripts/strava-teardown.mjs
// For real:
//   node --env-file=.env.local scripts/strava-teardown.mjs --run
//
// Needs: NEXT_PUBLIC_SUPABASE_URL, STRIDE_SUPABASE_SERVICE_ROLE_KEY,
//        STRIDE_STRAVA_CLIENT_ID, STRIDE_STRAVA_CLIENT_SECRET, STRIDE_STRAVA_TOKEN_KEY
//
// Safe to re-run: a member already handled has no row left, and a refresh
// token Strava rejects is treated as already revoked. No token, key or secret
// is ever printed.

import { createDecipheriv } from 'node:crypto'

const RUN = process.argv.includes('--run')

const REQUIRED = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'STRIDE_SUPABASE_SERVICE_ROLE_KEY',
  'STRIDE_STRAVA_CLIENT_ID',
  'STRIDE_STRAVA_CLIENT_SECRET',
  'STRIDE_STRAVA_TOKEN_KEY',
]
const missing = REQUIRED.filter(name => !process.env[name])
if (missing.length) {
  console.error(`Missing env vars: ${missing.join(', ')}`)
  process.exit(1)
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_KEY = process.env.STRIDE_SUPABASE_SERVICE_ROLE_KEY
const CLIENT_ID = process.env.STRIDE_STRAVA_CLIENT_ID
const CLIENT_SECRET = process.env.STRIDE_STRAVA_CLIENT_SECRET

const STRAVA_OAUTH = 'https://www.strava.com/oauth'
const STRAVA_API = 'https://www.strava.com/api/v3'
const USER_AGENT = 'StrideRunClub/1.0 (+https://www.strideclub.in)'
const TIMEOUT_MS = 15_000

// Same stored format the app wrote: `v1.<iv>.<auth tag>.<ciphertext>`, base64url.
function decryptToken(stored) {
  const key = Buffer.from(process.env.STRIDE_STRAVA_TOKEN_KEY, 'base64')
  const [version, iv, tag, ciphertext] = stored.split('.')
  if (version !== 'v1' || !iv || !tag || !ciphertext) throw new Error('unrecognised token format')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8')
}

async function supabase(path, init = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Supabase ${init.method ?? 'GET'} ${path.split('?')[0]} returned ${res.status}`)
  return res.status === 204 ? null : res.json()
}

function postStravaOAuth(path, body) {
  return fetch(`${STRAVA_OAUTH}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
}

/** 'revoked' | 'already_revoked'. Throws on anything that needs a retry. */
async function revokeOnStrava(connection) {
  // Always refresh: stored access tokens last six hours and are usually stale.
  const refresh = await postStravaOAuth('token', {
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    grant_type: 'refresh_token',
    refresh_token: decryptToken(connection.refresh_token_enc),
  })
  // The member already removed Stride on Strava: nothing left to revoke.
  if (refresh.status === 400 || refresh.status === 401) return 'already_revoked'
  if (!refresh.ok) throw new Error(`token refresh returned ${refresh.status}`)
  const { access_token: accessToken } = await refresh.json()

  const res = await postStravaOAuth('deauthorize', { access_token: accessToken })
  if (res.status === 401) return 'already_revoked'
  if (!res.ok) throw new Error(`deauthorize returned ${res.status}`)
  return 'revoked'
}

async function deleteLocalData(userId) {
  const filter = `user_id=eq.${encodeURIComponent(userId)}`
  await supabase(`strava_activities?${filter}`, { method: 'DELETE' })
  await supabase(`strava_connections?${filter}`, { method: 'DELETE' })
}

// Strava's subscription endpoints take the app credentials as query params;
// there is no header or body form for them.
function subscriptionsUrl(id) {
  const params = new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET })
  return `${STRAVA_API}/push_subscriptions${id ? `/${id}` : ''}?${params}`
}

async function removeWebhookSubscriptions() {
  const list = await fetch(subscriptionsUrl(), {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!list.ok) throw new Error(`listing subscriptions returned ${list.status}`)
  const subscriptions = await list.json()
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
    console.log('Webhook: no subscription registered. Nothing to delete.')
    return true
  }

  let ok = true
  for (const { id } of subscriptions) {
    if (!RUN) { console.log(`Webhook: would delete subscription ${id}`); continue }
    const res = await fetch(subscriptionsUrl(id), {
      method: 'DELETE',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.ok) console.log(`Webhook: deleted subscription ${id}`)
    else { ok = false; console.error(`Webhook: deleting subscription ${id} returned ${res.status}`) }
  }
  return ok
}

console.log(RUN ? 'Strava teardown: LIVE run\n' : 'Strava teardown: dry run, nothing will change (add --run to act)\n')

const connections = await supabase('strava_connections?select=user_id,refresh_token_enc&order=connected_at.asc')
console.log(`Connected members: ${connections.length}`)

let failures = 0
for (const [index, connection] of connections.entries()) {
  const label = `  ${index + 1}/${connections.length} user ${connection.user_id.slice(0, 8)}…`
  if (!RUN) { console.log(`${label} would be deauthorised and their synced data deleted`); continue }
  try {
    const outcome = await revokeOnStrava(connection)
    await deleteLocalData(connection.user_id)
    console.log(`${label} ${outcome === 'revoked' ? 'deauthorised on Strava' : 'was already revoked on Strava'}; local data deleted`)
  } catch (err) {
    failures += 1
    console.error(`${label} FAILED (${err instanceof Error ? err.message : 'unknown error'}); row left in place, re-run to retry`)
  }
}

console.log('')
let webhookOk = false
try {
  webhookOk = await removeWebhookSubscriptions()
} catch (err) {
  console.error(`Webhook: FAILED (${err instanceof Error ? err.message : 'unknown error'})`)
}

console.log('')
if (!RUN) {
  console.log('Dry run finished. Re-run with --run to act.')
} else if (failures === 0 && webhookOk) {
  console.log('Done. Every member is deauthorised and the webhook is gone. The drop migration is safe to run once the new code is deployed.')
} else {
  console.error(`Finished with problems: ${failures} member(s) failed${webhookOk ? '' : ', webhook not removed'}. Re-run before dropping the tables.`)
  process.exitCode = 1
}
