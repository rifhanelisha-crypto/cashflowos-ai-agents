import 'server-only'
import crypto from 'crypto'
import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { supabase, supabaseConfigured } from './supabase'
import { SESSION_COOKIE, verifySession } from './session'
import type { Role } from './roles'

// Who is looking at this page right now. Read fresh from the database on every
// request, so a role change or "Disable" takes effect immediately.
export type CurrentUser = {
  id: number | null          // null = Owner logged in with the passcode
  name: string
  email: string | null
  role: Role
}

const PASSCODE_OWNER: CurrentUser = { id: null, name: 'Owner', email: null, role: 'owner' }

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // No passcode set at all → the app isn't locked (setup mode), act as owner.
  if (!(process.env.APP_PASSCODE ?? '').trim()) return PASSCODE_OWNER
  const uid = await verifySession((await cookies()).get(SESSION_COOKIE)?.value)
  if (!uid) return null
  if (uid === 'owner') return PASSCODE_OWNER
  if (!supabaseConfigured) return null
  const { data } = await supabase
    .from('app_users')
    .select('id, name, email, role, status')
    .eq('id', Number(uid))
    .maybeSingle()
  if (!data || data.status !== 'active') return null
  return { id: data.id, name: data.name, email: data.email, role: data.role as Role }
})

// The label used in the activity log.
export const actorName = (u: CurrentUser | null) =>
  !u ? 'Unknown' : u.id === null ? 'Owner (passcode)' : `${u.name} <${u.email}>`

export async function logActivity(actor: string, action: string, detail?: string) {
  if (!supabaseConfigured) return
  const { error } = await supabase.from('activity_log').insert({ actor, action, detail: detail ?? null })
  if (error) console.warn('[CFO] could not write activity log:', error.message)
}

// ---- passwords (scrypt, salted) ----
export function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex')
  return `scrypt$${salt}$${hash}`
}

export function checkPassword(pw: string, stored: string | null | undefined) {
  if (!stored) return false
  const [algo, salt, hash] = stored.split('$')
  if (algo !== 'scrypt' || !salt || !hash) return false
  const a = crypto.scryptSync(pw, salt, 64)
  const b = Buffer.from(hash, 'hex')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

// ---- one-time invite / reset links ----
export const INVITE_DAYS = 7
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex')

export function newLinkToken() {
  const token = crypto.randomBytes(24).toString('base64url')
  return {
    token,
    token_hash: sha256(token),
    token_expires_at: new Date(Date.now() + INVITE_DAYS * 86400_000).toISOString(),
  }
}

// The app's own address for invite links. APP_URL (your live address) wins, so a
// link made while testing on localhost still works for the person you send it to.
export async function appOrigin() {
  const fixed = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '')
  if (fixed) return fixed
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000'
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}
