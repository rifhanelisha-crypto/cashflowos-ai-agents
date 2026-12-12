import './globals.css'
import type { Metadata, Viewport } from 'next'
import Nav from './_components/Nav'
import BottomNav from './_components/BottomNav'
import ConnStatus from './_components/ConnStatus'
import { getPendingCount } from '@/lib/records'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import Mascot from './_components/Mascot'
import { ROLE_LABEL, ROLE_TABS, canSee, firstTab } from '@/lib/roles'

export const metadata: Metadata = {
  title: 'Elisha',
  description: 'Your Money Robot — one AI HQ for the whole business.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Elisha', statusBarStyle: 'default' },
}

// theme-color drives the phone status-bar tint when installed to the home screen.
export const viewport: Viewport = {
  themeColor: '#FAF7F2',
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // proxy.ts stamps the path on every app page. Pages it skips (login, invite
  // links) have no stamp and get a bare screen with no sidebar.
  const path = (await headers()).get('x-pathname')
  if (!path) {
    return (
      <html lang="en"><body>{children}</body></html>
    )
  }

  const user = await getCurrentUser()
  // Cookie was fine but the account is gone / turned off → back to login.
  if (!user) redirect('/login')

  // Staff and Viewers have no Dashboard: send them to their first tab.
  if (path === '/' && !canSee(user.role, '/')) redirect(firstTab(user.role))
  const allowed = ROLE_TABS[user.role]
  const pending = allowed.includes('/approvals') ? await getPendingCount() : 0

  const body = canSee(user.role, path) ? children : (
    <div className="empty" style={{ marginTop: 40 }}>
      <Mascot mood="worried" size={84} />
      🔒 Your role (<b>{ROLE_LABEL[user.role]}</b>) doesn&apos;t include this page.<br />
      Ask the owner if you need access.
    </div>
  )

  return (
    <html lang="en">
      <body>
        <div className="app">
          {/* Desktop sidebar — hidden on phones (BottomNav takes over ≤768px). */}
          <aside className="side">
            <div className="brand"><img className="logo" src="/icons/logo.svg" alt="" /> Elisha</div>
            <Nav pendingCount={pending} allowed={allowed} />
            <div className="side-mascot"><Mascot mood="happy" size={58} /></div>
            <div className="whoami">
              <p className="who-name">{user.name}</p>
              <p className="who-role">{ROLE_LABEL[user.role]}{user.email ? ` · ${user.email}` : ''}</p>
              <form action="/api/logout" method="post"><button className="btn ghost sm" type="submit">Log out</button></form>
            </div>
          </aside>
          <main className="main"><ConnStatus />{body}</main>
        </div>
        {/* Phone bottom bar — hidden on desktop. */}
        <BottomNav allowed={allowed} who={`${user.name} · ${ROLE_LABEL[user.role]}`} />
      </body>
    </html>
  )
}
