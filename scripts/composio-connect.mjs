// One-time: connect your Gmail to your Composio project so the 8am cloud job can
// read receipt emails. Usage:  node scripts/composio-connect.mjs
// Reads COMPOSIO_API_KEY from .env. Prints a link — open it and click Allow.
// Run it again afterwards to confirm the connection is ACTIVE.
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(readFileSync('.env', 'utf8').split(/\r?\n/)
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
const KEY = env.COMPOSIO_API_KEY
const USER = env.COMPOSIO_USER_ID || 'elisha-owner'
if (!KEY) { console.error('Add COMPOSIO_API_KEY=... to .env first.'); process.exit(1) }

const BASE = 'https://backend.composio.dev/api/v3'
const api = async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'x-api-key': KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j).slice(0, 400)}`)
  return j
}

// Already connected?
const accts = await api('GET', `/connected_accounts?toolkit_slugs=gmail&user_ids=${USER}`)
const active = (accts.items ?? []).filter(a => a.status === 'ACTIVE')
if (active.length) {
  console.log(`✅ Gmail is connected for "${USER}". Account id: ${active[0].id}`)
  process.exit(0)
}

// Find or create a Composio-managed Gmail auth config.
const cfgs = await api('GET', '/auth_configs?toolkit_slug=gmail')
let cfg = (cfgs.items ?? []).find(c => c.status !== 'DISABLED')
if (!cfg) {
  const made = await api('POST', '/auth_configs', { toolkit: { slug: 'gmail' }, auth_config: { type: 'use_composio_managed_auth' } })
  cfg = made.auth_config ?? made
}
const link = await api('POST', '/connected_accounts', { auth_config: { id: cfg.id }, connection: { user_id: USER } })
const url = link.redirect_url ?? link.redirect_uri ?? link.connectionData?.redirectUrl ?? link.connection_data?.val?.redirectUrl
console.log('🔗 Open this link, pick your Gmail and click Allow:\n' + (url ?? JSON.stringify(link).slice(0, 600)))
