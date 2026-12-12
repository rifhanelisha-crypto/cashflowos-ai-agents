import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { checkPassword, logActivity } from '@/lib/auth'
import { SESSION_COOKIE, cookieOptions, signSession } from '@/lib/session'

// Two ways in:
//  • { passcode }          → the Owner key (APP_PASSCODE), full access.
//  • { email, password }   → a personal login created from the Admin tab.
// On success we set a signed session cookie (never the password itself).
export const runtime = 'nodejs'

const bad = (reason: string, status = 401) => NextResponse.json({ ok: false, reason }, { status })

export async function POST(req: Request) {
  const passcode = (process.env.APP_PASSCODE ?? '').trim()
  if (!passcode) return NextResponse.json({ ok: false, reason: 'no_passcode_set' }, { status: 200 })

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return bad('bad_request', 400)

  let uid: string | null = null
  let actor = ''

  if (typeof body.passcode === 'string') {
    // Timing-safe compare of fixed-length hashes.
    const a = crypto.createHash('sha256').update(body.passcode.trim()).digest()
    const b = crypto.createHash('sha256').update(passcode).digest()
    if (!crypto.timingSafeEqual(a, b)) return bad('wrong_passcode')
    uid = 'owner'
    actor = 'Owner (passcode)'
  } else if (typeof body.email === 'string' && typeof body.password === 'string') {
    if (!supabaseConfigured) return bad('not_configured', 500)
    const email = body.email.trim().toLowerCase()
    const { data: u } = await supabase
      .from('app_users')
      .select('id, name, email, status, password_hash')
      .eq('email', email)
      .maybeSingle()
    // Same answer for "no such user" and "wrong password" — don't reveal which.
    if (!u || !checkPassword(body.password, u.password_hash)) {
      await logActivity(email || 'unknown', 'login_failed', 'Wrong email or password')
      return bad('wrong_login')
    }
    if (u.status === 'disabled') return bad('disabled', 403)
    if (u.status !== 'active') return bad('wrong_login')
    uid = String(u.id)
    actor = `${u.name} <${u.email}>`
    await supabase.from('app_users').update({ last_login_at: new Date().toISOString() }).eq('id', u.id)
  } else {
    return bad('bad_request', 400)
  }

  await logActivity(actor, 'login')
  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, await signSession(uid), cookieOptions)
  return res
}
