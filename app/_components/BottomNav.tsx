'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import MoreSheet, { type MoreTab } from './MoreSheet'

// 👉 The phone bottom bar (shown ≤768px). Four thumb-size primary tabs + a
//    "More" button that opens the slide-up sheet with everything else, so all
//    10 sections stay reachable on a phone. Keep this in sync with Nav.tsx.
const PRIMARY = [
  { href: '/', label: 'Dashboard', ico: '🏠' },
  { href: '/cash-in', label: 'Cash In', ico: '💰' },
  { href: '/cash-out', label: 'Cash Out', ico: '🧾' },
  { href: '/approvals', label: 'Approvals', ico: '🙋' },
]

// Everything not on the bottom bar lives in the More sheet.
const MORE: MoreTab[] = [
  { href: '/inventory', label: 'Inventory', ico: '📦' },
  { href: '/latex', label: 'Latex Usage', ico: '🧪' },
  { href: '/leads', label: 'Leads', ico: '🧲' },
  { href: '/customers', label: 'Customers', ico: '🧑‍🤝‍🧑' },
  { href: '/content', label: 'Content', ico: '📣' },
  { href: '/tasks', label: 'Tasks', ico: '✅' },
  { href: '/employees', label: 'AI Employees', ico: '🤖' },
  { href: '/vault', label: 'Vault', ico: '🗄️' },
  { href: '/admin', label: 'Admin', ico: '🔑' },
]

export default function BottomNav({ allowed, who }: { allowed?: string[]; who?: string }) {
  const ok = (t: { href: string }) => !allowed || allowed.includes(t.href)
  // Fill the bar with the person's first 4 tabs; everything else goes in More.
  const all = [...PRIMARY, ...MORE].filter(ok)
  const primary = all.slice(0, 4)
  const more = all.slice(4)
  const path = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const moreActive = more.some(t => t.href === path)
  return (
    <>
      <nav className="bottomnav">
        {primary.map(t => (
          <Link
            key={t.href}
            href={t.href}
            className={path === t.href ? 'active' : ''}
            onClick={() => setMoreOpen(false)}
          >
            <span className="ico" aria-hidden="true">{t.ico}</span>
            {t.label}
          </Link>
        ))}
        <button
          type="button"
          className={`bn-more${moreActive ? ' active' : ''}`}
          onClick={() => setMoreOpen(v => !v)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
        >
          <span className="ico" aria-hidden="true">⋯</span>
          More
        </button>
      </nav>
      <MoreSheet tabs={more} who={who} open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  )
}
