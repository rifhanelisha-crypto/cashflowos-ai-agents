// 👉 The Latex Usage tab: the daily form, stock left, and every day's usage.
// Days come from the CPD daily report (Gmail) or the form; rules in lib/latex-rules.ts.
import Link from 'next/link'
import Stat from '@/app/_components/Stat'
import RulesPanel from '@/app/_components/RulesPanel'
import { getCurrentUser } from '@/lib/auth'
import { canEdit } from '@/lib/roles'
import { loadLatex, kgFmt, myToday } from '@/lib/latex'
import { LATEX_FRAMEWORK, LATEX_RULES, LATEX_TYPES, ODD_FACTOR, AVERAGE_DAYS } from '@/lib/latex-rules'
import LatexForm from './LatexForm'
import LatexChart from './LatexChart'

export const dynamic = 'force-dynamic'

const short = (t: string) => t.replace(' / LG PETRONAS', '')
const dayLabel = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-MY', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export default async function Latex() {
  const me = await getCurrentUser()
  const { days, avg, stock, stockAsOf, cover, stockByType } = await loadLatex()
  const today = myToday()
  const todayDay = days.find(d => d.date === today)
  const max = Math.max(1, ...days.map(d => d.kg))

  return (
    <>
      <h1 className="ph">Latex Usage 🧪</h1>
      <p className="cap">Daily latex used at P6-CPD, from the CPD daily report in Gmail or the form below. Summary on Telegram at 6pm.</p>

      <div className="grid">
        <Stat label="Used today" value={todayDay ? kgFmt(todayDay.kg) : 'Not filled yet'} />
        <Stat label={`${AVERAGE_DAYS}-day average`} value={avg ? kgFmt(avg) : '—'} />
        <Stat label={`Stock left${stockAsOf ? ` (${dayLabel(stockAsOf)})` : ''}`} value={stock != null ? kgFmt(stock) : '—'} />
        <Stat label="Days of cover" value={cover ? `${cover.toFixed(1)} days` : '—'} />
      </div>

      <section className="panel latex-card">
        <p className="panel-title">📝 Today&apos;s usage form</p>
        <p className="cap">Saves straight away. A day over {ODD_FACTOR}× the average ({avg ? kgFmt(ODD_FACTOR * avg) : '—'}) waits for an Owner/Manager ✅ in <Link href="/approvals">Approvals</Link>.</p>
        <LatexForm today={today} canSubmit={!!me && canEdit(me.role)} />
      </section>

      {Object.keys(stockByType).length > 0 && (
        <div className="grid">
          {LATEX_TYPES.filter(t => stockByType[t] != null).map(t => (
            <Stat key={t} label={`📦 ${short(t)}`} value={kgFmt(stockByType[t])} />
          ))}
        </div>
      )}

      {days.some(d => Object.keys(d.byType).length) && (
        <section className="panel latex-card">
          <p className="panel-title">📊 Latex used per day, by type</p>
          <LatexChart types={LATEX_TYPES} avg={avg}
            days={[...days].filter(d => Object.keys(d.byType).length).slice(0, 31).reverse().map(d => ({ date: d.date, byType: d.byType, total: d.kg }))} />
        </section>
      )}

      <p className="rowlabel">Daily usage</p>
      {days.length === 0 ? <p className="cap">No usage yet. Fill the form above.</p> : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Day</th><th>Used</th>
              {LATEX_TYPES.map(t => <th key={t}>{short(t)}</th>)}
              <th>From</th>
            </tr>
          </thead>
          <tbody>
            {days.map(d => (
              <tr key={d.date}>
                <td data-label="Day">{dayLabel(d.date)}</td>
                <td data-label="Used">
                  <b>{kgFmt(d.kg)}</b>
                  <div className="latex-bar"><span style={{ width: `${(d.kg / max) * 100}%` }} className={avg && d.kg > ODD_FACTOR * avg ? 'odd' : ''} /></div>
                </td>
                {LATEX_TYPES.map(t => <td key={t} data-label={short(t)}>{d.byType[t] ? kgFmt(d.byType[t]) : '—'}</td>)}
                <td data-label="From">
                  <span className="pill">{d.source === 'report' ? '📊 CPD report' : `📝 Form ×${d.entries.length}`}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <RulesPanel title="📜 Latex Usage agent rules" sub="Hartalega P6-CPD · type /latexrules in Telegram"
        framework={LATEX_FRAMEWORK} rules={LATEX_RULES} collapsed />
    </>
  )
}
