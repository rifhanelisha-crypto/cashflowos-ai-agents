import type { Zone } from '@/lib/money-rules'

// One agent's rules: the 4-step framework + the 3 zones. Used by the AI Employees
// and Latex tabs. Pure display; the rules themselves live in lib/*-rules.ts.
const ZONE_LABEL: Record<Zone, string> = { green: '🟢 Autopilot', yellow: '🟡 Ask-first', red: '🔴 Never' }
const ZONE_SUB: Record<Zone, string> = {
  green: 'Small and reversible: does it, then tells you.',
  yellow: 'Real consequences: proposes, waits for your ✅.',
  red: 'Not possible: the robot has no button for these.',
}

export default function RulesPanel(props: {
  title: string
  sub: string
  framework: { when: string[]; lookAt: string[]; propose: string[]; askBefore: string[] }
  rules: { n: number; zone: Zone; action: string }[]
  collapsed?: boolean
}) {
  const { framework: f, rules } = props
  const body = (
    <>
      <div className="rules-frame">
        {([['1. When', f.when], ['2. Look at', f.lookAt], ['3. Propose', f.propose], ['4. Ask before', f.askBefore]] as const).map(([h, items]) => (
          <div className="rules-step" key={h}>
            <p className="rules-step-h">{h}</p>
            <ul>{items.map(i => <li key={i}>{i}</li>)}</ul>
          </div>
        ))}
      </div>
      <div className="rules-zones">
        {(['green', 'yellow', 'red'] as Zone[]).map(z => (
          <div className={`rules-zone ${z}`} key={z}>
            <p className="rules-zone-h">{ZONE_LABEL[z]}</p>
            <p className="rules-zone-sub">{ZONE_SUB[z]}</p>
            <ol start={rules.find(r => r.zone === z)!.n}>
              {rules.filter(r => r.zone === z).map(r => <li key={r.n}>{r.action}</li>)}
            </ol>
          </div>
        ))}
      </div>
    </>
  )
  if (props.collapsed) {
    return (
      <details className="rules-card rules-fold">
        <summary className="rules-h">{props.title} <span className="cap">{props.sub} · tap to show</span></summary>
        {body}
      </details>
    )
  }
  return (
    <section className="rules-card">
      <h2 className="rules-h">{props.title} <span className="cap">{props.sub}</span></h2>
      {body}
    </section>
  )
}
