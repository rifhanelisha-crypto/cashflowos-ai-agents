import { NextResponse } from 'next/server'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { hashPassword, logActivity, sha256 } from '@/lib/auth'
import { SESSION_COOKIE, cookieOptions, signSession } from '@/lib/session'

// Accept an invite / reset link: { token, password } → set the password,
// activate the account, use up the link, and log the person straight in.
export const runtime = 'nodejs'

export async function POST(req: Request) {
  if (!supabaseConfigured) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 500 })
  const body = await req.json().catch(() => null)
  const token = typeof body?.token === 'string' ? body.token : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (password.length < 8) return NextResponse.json({ ok: false, reason: 'short' }, { status: 400 })

  const { data: u } = await supabase
    .from('app_users')
    .select('id, name, email, status, token_expires_at')
    .eq('token_hash', sha256(token))
    .maybeSingle()
  if (!u || u.status === 'disabled' || !u.token_expires_at || new Date(u.token_expires_at).getTime() < Date.now()) {
    return NextResponse.json({ ok: false, reason: 'invalid_link' }, { status: 400 })
  }

  const firstTime = u.status === 'invited'
  const { error } = await supabase
    .from('app_users')
    .update({
      password_hash: hashPassword(password),
      status: 'active',
      token_hash: null,
      token_expires_at: null,
      last_login_at: new Date().toISOString(),
    })
    .eq('id', u.id)
  if (error) return NextResponse.json({ ok: false, reason: 'save_failed' }, { status: 500 })

  await logActivity(`${u.name} <${u.email}>`, firstTime ? 'invite_accepted' : 'password_reset', 'Set their password')
  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, await signSession(String(u.id)), cookieOptions)
  return res
}
