import { AGENTS } from '@/agents/registry'
import { FRAMEWORK, RULES, ZONE_LABEL, type Zone } from '@/lib/money-rules'
import { supabase, supabaseConfigured } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

// The last time each robot ran, and how it went. Feeds the "last run" line on each
// employee card. Guarded so an unconfigured/placeholder Supabase returns an empty
// map instantly (no ~7s hang) instead of blocking the whole tab.
type LastRun = { outcome: string | null; when: string }

async function getLastRuns(): Promise<Record<string, LastRun>> {
  if (!supabaseConfigured) return {}
  const { data, error } = await supabase
    .from('agent_runs')
    .select('agent_key, outcome, started_at, finished_at')
    .order('started_at', { ascending: false })
  if (error) {
    console.error('[CFO] could not read agent_runs:', error.message)
    return {}
  }
  // Rows come newest-first, so the FIRST time we see an agent_key is its latest run.
  const latest: Record<string, LastRun> = {}
  for (const r of data ?? []) {
    if (r.agent_key && !latest[r.agent_key]) {
      latest[r.agent_key] = { outcome: r.outcome, when: r.finished_at || r.started_at }
    }
  }
  return latest
}

// Map a run outcome to a small pill class (reuses the .pill styles in globals.css).
function outcomeClass(outcome: string | null): string {
  const o = (outcome || '').toLowerCase()
  if (o === 'ok' || o === 'done' || o === 'executed') return 'done'
  if (o === 'failed' || o === 'error') return 'failed'
  if (o === 'escalated') return 'pending'
  return 'open'
}

export default async function Employees() {
  const lastRuns = await getLastRuns()

  return (
    <>
      <h1 className="ph">AI Employees 🤖</h1>
      <p className="cap">Your robot team — each one&apos;s job and how much it&apos;s allowed to do on its own.</p>

      <section className="rules-card">
        <h2 className="rules-h">📜 Money Agent rules <span className="cap">personal finance + Hartalega work · type /rules in Telegram</span></h2>
        <div className="rules-frame">
          {([
            ['1. When', FRAMEWORK.when],
            ['2. Look at', FRAMEWORK.lookAt],
            ['3. Propose', FRAMEWORK.propose],
            ['4. Ask before', FRAMEWORK.askBefore],
          ] as const).map(([h, items]) => (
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
              <p className="rules-zone-sub">
                {z === 'green' ? 'Small and reversible: does it, then tells you.' : z === 'yellow' ? 'Real consequences: proposes, waits for your ✅.' : 'Not possible: the robot has no button for these.'}
              </p>
              <ol start={RULES.find(r => r.zone === z)!.n}>
                {RULES.filter(r => r.zone === z).map(r => <li key={r.n}>{r.action}</li>)}
              </ol>
            </div>
          ))}
        </div>
      </section>

      {AGENTS.map(a => {
        const run = lastRuns[a.key]
        return (
          <div className="agent-card" key={a.key}>
            <p className="ac-name">
              <span aria-hidden="true">{a.emoji}</span> {a.label}
              {run ? (
                <span className={`pill ${outcomeClass(run.outcome)}`}>{run.outcome || 'ran'}</span>
              ) : (
                <span className="pill open">not run yet</span>
              )}
            </p>
            <p className="ac-role">{a.autonomyNote}</p>
            <p className="ac-lastrun">
              {run
                ? `Last run: ${new Date(run.when).toLocaleString('en-MY')}`
                : 'Last run: — (this robot hasn’t done anything yet)'}
            </p>
          </div>
        )
      })}
    </>
  )
}
