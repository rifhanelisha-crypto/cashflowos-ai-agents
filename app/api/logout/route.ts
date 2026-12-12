import { NextResponse } from 'next/server'
import { actorName, getCurrentUser, logActivity } from '@/lib/auth'
import { SESSION_COOKIE } from '@/lib/session'

export const runtime = 'nodejs'

// Log out: clear the cookie and go back to the login screen.
export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (user) await logActivity(actorName(user), 'logout')
  const res = NextResponse.redirect(new URL('/login', req.url), 303)
  res.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 })
  return res
}
