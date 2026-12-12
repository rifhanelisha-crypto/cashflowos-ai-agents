import { Fragment } from 'react'
import type { Funnel } from '@/lib/records'
import CountUp from './CountUp'

// The whole-business river on the Dashboard: Views → Leads → Appointments →
// Closed → Nurture, drawn as a tapering funnel. Each stage shows its count, and
// the stage-to-stage conversion % sits BETWEEN each pair. Pure presentation —
// the numbers come from getFunnel() (lib/records.ts). Styles: .funnel in globals.css.
const STAGES = [
  { label: 'Views', cls: 'views', hint: 'people who saw your content' },
  { label: 'Leads', cls: 'leads', hint: 'new + contacted' },
  { label: 'Appointments', cls: 'appts', hint: 'demos & calls booked' },
  { label: 'Closed', cls: 'closed', hint: 'deals won' },
  { label: 'Nurture', cls: 'nurture', hint: 'not yet — keep warm' },
] as const

// Fixed taper so the shape always reads as a funnel, whatever the numbers.
const WIDTHS = [100, 84, 68, 52, 40]

export default function FunnelBar({ funnel }: { funnel: Funnel }) {
  const values = [funnel.views, funnel.leads, funnel.appointments, funnel.closed, funnel.nurture]
  return (
    <section className="funnel panel">
      <div className="panel-head">
        <h2>The Funnel</h2>
        <span className="panel-note">your whole business as one river</span>
      </div>
      <div className="funnel-stack">
        {STAGES.map((s, i) => (
          <Fragment key={s.cls}>
            <div className={`fstage ${s.cls}`} style={{ width: `${WIDTHS[i]}%` }}>
              <span className="fnum"><CountUp value={values[i].toLocaleString('en-MY')} /></span>
              <span className="flabel">{s.label}</span>
              <span className="fhint">{s.hint}</span>
            </div>
            {i < STAGES.length - 1 && (
              <div className="fconv" aria-label={`${funnel.pct[i]}% convert to ${STAGES[i + 1].label}`}>
                <span className="p">↓ {funnel.pct[i] === 0 && values[i + 1] > 0 ? '<1' : funnel.pct[i]}%</span>
              </div>
            )}
          </Fragment>
        ))}
      </div>
    </section>
  )
}
