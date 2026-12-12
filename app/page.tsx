import Link from 'next/link'
import { getRecords, getFunnel, rm, type Rec } from '@/lib/records'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import FunnelBar from '@/app/_components/FunnelBar'
import Stat from '@/app/_components/Stat'
import Mascot, { type Mood } from '@/app/_components/Mascot'

export const dynamic = 'force-dynamic'

// Count of proposals still waiting on a human YES — the 🙋 number. Guarded so an
// unconfigured/placeholder Supabase returns 0 instantly instead of hanging.
async function proposedCount(): Promise<number> {
  if (!supabaseConfigured) return 0
  const { count, error } = await supabase
    .from('agent_actions')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'proposed')
  if (error) return 0
  return count ?? 0
}

const OWED = ['waiting', 'overdue', 'unpaid', 'pending']
const TZ = 'Asia/Kuala_Lumpur'

function greeting(now: Date) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: TZ }).format(now))
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

// Whole days between two YYYY-MM-DD dates (b - a).
const dayDiff = (a: string, b: string) =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000)

export default async function Dashboard() {
  const [rows, waiting] = await Promise.all([getRecords(), proposedCount()])
  const funnel = getFunnel(rows)

  const now = new Date()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now) // YYYY-MM-DD
  const dateLabel = new Intl.DateTimeFormat('en-MY', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ,
  }).format(now)

  // ── The Money row ───────────────────────────────────────────────
  const pick = (cat: string, statuses?: string[]) =>
    rows.filter(r => r.category === cat && (!statuses || statuses.includes((r.status || '').toLowerCase())))
  const total = (rs: Rec[]) => rs.reduce((s, r) => s + Number(r.amount || 0), 0)

  const inRows = pick('cash_in')
  const outRows = pick('cash_out')
  const owedRows = pick('cash_in', OWED)
  const cashIn = total(inRows)
  const cashOut = total(outRows)
  const net = cashIn - cashOut
  const owed = total(owedRows)
  const margin = cashIn > 0 ? Math.round((net / cashIn) * 100) : 0

  // ── Who owes me — unpaid invoices, most overdue first ───────────
  const debtors = owedRows
    .map(r => ({ r, late: r.due_date ? dayDiff(r.due_date, today) : -9999 }))
    .sort((a, b) => b.late - a.late)
  const overdue = debtors.filter(d => d.late > 0)
  const owedMax = Math.max(1, ...debtors.map(d => Number(d.r.amount || 0)))

  const summary = [
    `${net >= 0 ? 'up' : 'down'} ${rm(Math.abs(net))} net`,
    overdue.length ? `${overdue.length} invoice${overdue.length > 1 ? 's' : ''} overdue` : 'nothing overdue',
    waiting ? `${waiting} waiting on your YES` : 'no approvals waiting',
  ]

  // Eli's mood follows the business.
  const [mood, say]: [Mood, string] =
    rows.length === 0 ? ['sleepy', 'Nothing here yet… feed me some invoices! 😴']
    : overdue.length ? ['worried', `Eep! ${overdue.length} invoice${overdue.length > 1 ? 's are' : ' is'} late. Let's chase them!`]
    : waiting ? ['happy', `${waiting} thing${waiting > 1 ? 's need' : ' needs'} your YES 🙋`]
    : cashIn > 0 && net > 0 ? ['celebrate', `Woohoo! You're up ${rm(net)}! 🎉`]
    : cashIn === 0 ? ['happy', 'Add your sales and I\'ll show your profit ✨']
    : ['happy', 'All calm today ✨']

  return (
    <div className="dash">
      {/* Hero — greeting + the one-line story of the business */}
      <section className="hero">
        <div>
          <p className="hero-date">{dateLabel}</p>
          <h1 className="hero-title">{greeting(now)} 👋</h1>
          <p className="hero-sub">
            You&apos;re <b>{summary[0]}</b> · {summary[1]} · {summary[2]}.
          </p>
        </div>
        <Mascot mood={mood} say={say} size={92} />
        {waiting > 0 && (
          <Link href="/approvals" className="hero-cta">
            Review {waiting} approval{waiting > 1 ? 's' : ''} →
          </Link>
        )}
      </section>

      {/* Row 1 — the money + the 🙋 count */}
      <p className="rowlabel">The Money</p>
      <div className="grid money">
        <Stat tone="in" icon="↓" label="Cash In" value={rm(cashIn)} sub={`${inRows.length} payments & invoices`} href="/cash-in" />
        <Stat tone="out" icon="↑" label="Cash Out" value={rm(cashOut)} sub={`${outRows.length} expenses`} href="/cash-out" />
        <Stat tone="net" icon="≈" label="Net" value={rm(net)} sub={`${margin}% kept from every ringgit`} />
        <Stat tone="owed" icon="⏳" label="Who Owes Me" value={rm(owed)} sub={`${owedRows.length} unpaid · ${overdue.length} overdue`} href="/cash-in" />
        <Stat
          tone="yes"
          icon="🙋"
          label="Needs your YES"
          value={waiting}
          sub={waiting > 0 ? 'Tap to review →' : 'All clear ✓'}
          yes={waiting > 0}
          href="/approvals"
        />
      </div>

      {/* Row 2 — the funnel + who owes me */}
      <div className="dash-split">
        <FunnelBar funnel={funnel} />

        <section className="panel">
          <div className="panel-head">
            <h2>Who owes me</h2>
            <Link href="/cash-in" className="panel-link">See all →</Link>
          </div>
          {debtors.length === 0 ? (
            <p className="panel-empty">Everyone has paid. 🎉</p>
          ) : (
            <ul className="owe-list">
              {debtors.slice(0, 5).map(({ r, late }) => {
                const who = r.meta?.customer || r.title.split('—').pop()?.trim() || r.title
                return (
                  <li key={r.id}>
                    <div className="owe-top">
                      <span className="owe-who">{who}</span>
                      <span className="owe-amt">{rm(Number(r.amount || 0))}</span>
                    </div>
                    <div className="owe-track">
                      <span
                        className={`owe-fill${late > 0 ? ' late' : ''}`}
                        style={{ width: `${Math.max(8, (Number(r.amount || 0) / owedMax) * 100)}%` }}
                      />
                    </div>
                    <span className={`owe-when${late > 0 ? ' late' : ''}`}>
                      {late > 0 ? `${late} day${late > 1 ? 's' : ''} late` : late === 0 ? 'Due today' : late === -9999 ? 'No due date' : `Due in ${-late} day${-late > 1 ? 's' : ''}`}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
