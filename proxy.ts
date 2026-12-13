import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, verifySession } from './lib/session'

// The front door. In Next 16 this file is called `proxy.ts`.
//
// If APP_PASSCODE is set, every page needs a genuine signed login cookie
// (owner passcode or a personal email login). Anyone without one is sent to
// /login. Which TABS each person may open is decided in app/layout.tsx using
// lib/roles.ts — this file only checks "is this a real, logged-in person?".
// If APP_PASSCODE is NOT set, we don't gate anything (setup mode).
export async function proxy(req: NextRequest) {
  // Pass the path to the layout so it can apply the role rules.
  const reqHeaders = new Headers(req.headers)
  reqHeaders.set('x-pathname', req.nextUrl.pathname)
  const pass = () => NextResponse.next({ request: { headers: reqHeaders } })

  const passcode = (process.env.APP_PASSCODE ?? '').trim()
  if (!passcode) return pass()

  if (await verifySession(req.cookies.get(SESSION_COOKIE)?.value)) return pass()

  const url = req.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  return NextResponse.redirect(url)
}

// Reachable WITHOUT a login cookie:
//   • /login, /api/login            — you can't log in through a locked login page
//   • /invite/*, /api/invite        — set-your-password links for new users
//   • /api/telegram                 — Telegram's webhook (has its own secret-header guard)
//   • /api/cron-daily, /api/cron-latex — the daily crons (own Bearer guard)
//   • /manifest.webmanifest, /manifest.json, /icons/*, /favicon.ico, /_next/*
export const config = {
  matcher: [
    '/((?!login|api/login|invite|api/invite|api/telegram|api/cron-daily|api/cron-latex|manifest\\.webmanifest|manifest\\.json|icons|_next|favicon\\.ico).*)',
  ],
}
