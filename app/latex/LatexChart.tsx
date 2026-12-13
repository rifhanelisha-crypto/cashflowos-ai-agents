'use client'
import { useState } from 'react'

// Daily latex used, stacked by latex type (oldest → newest).
// Colours: categorical slots 1–4 in fixed order, validated (scripts/validate_palette.js).
// Below 3:1 on the card, so identity is carried by the legend + the table under the chart.
export type ChartDay = { date: string; byType: Record<string, number>; total: number }

const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600']
const W = 1100, H = 300, PAD = { l: 48, r: 8, t: 12, b: 28 }
const kg = (n: number) => `${Math.round(n).toLocaleString('en-MY')} kg`
const kShort = (n: number) => n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n))
const dayLabel = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-MY', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const short = (t: string) => t.replace(' / LG PETRONAS', '')

export default function LatexChart({ days, types, avg }: { days: ChartDay[]; types: readonly string[]; avg: number }) {
  const [hover, setHover] = useState<number | null>(null)
  if (!days.length) return null
  const max = Math.max(...days.map(d => d.total), avg) * 1.08
  const step = niceStep(max / 4)
  const top = Math.ceil(max / step) * step
  const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b
  const slot = iw / days.length
  const bw = Math.min(40, slot * 0.6)
  const y = (v: number) => PAD.t + ih - (v / top) * ih
  const totals = types.map(t => days.reduce((s, d) => s + (d.byType[t] || 0), 0))
  const grand = totals.reduce((a, b) => a + b, 0) || 1
  const h = hover != null ? days[hover] : null

  return (
    <div className="lx-chart">
      <div className="lx-legend">
        {types.map((t, i) => (
          <span key={t} className="lx-key">
            <i style={{ background: COLORS[i] }} />
            <b>{short(t)}</b> {kg(totals[i])} <em>{Math.round((totals[i] / grand) * 100)}%</em>
          </span>
        ))}
        <span className="lx-key avg"><i /> 14-day average</span>
      </div>

      <div className="lx-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Latex used per day by type, ${days[0].date} to ${days[days.length - 1].date}`}>
          {Array.from({ length: Math.round(top / step) + 1 }, (_, k) => k * step).map(v => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="lx-grid" />
              <text x={PAD.l - 8} y={y(v) + 4} className="lx-axis" textAnchor="end">{kShort(v)}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const x = PAD.l + i * slot + (slot - bw) / 2
            let acc = 0
            const segs = types.map((t, ti) => ({ t, ti, v: d.byType[t] || 0 })).filter(s => s.v > 0)
            return (
              <g key={d.date} className={hover != null && hover !== i ? 'lx-dim' : ''}>
                {segs.map((s, si) => {
                  const y0 = y(acc), y1 = y(acc + s.v); acc += s.v
                  const hgt = Math.max(0, y0 - y1 - (si < segs.length - 1 ? 2 : 0)) // 2px surface gap between fills
                  const isTop = si === segs.length - 1
                  return isTop
                    ? <path key={s.t} fill={COLORS[s.ti]} d={roundTop(x, y1, bw, hgt, Math.min(4, hgt))} />
                    : <rect key={s.t} x={x} y={y1 + (si < segs.length - 1 ? 2 : 0)} width={bw} height={hgt} fill={COLORS[s.ti]} />
                })}
                {(i % Math.ceil(days.length / 8) === 0 || i === days.length - 1) && (
                  <text x={x + bw / 2} y={H - 8} className="lx-axis" textAnchor="middle">{dayLabel(d.date)}</text>
                )}
                {/* hit target: the whole column, taller and wider than the bar */}
                <rect x={PAD.l + i * slot} y={PAD.t} width={slot} height={ih} fill="transparent"
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                  onTouchStart={() => setHover(i)} />
              </g>
            )
          })}
          {avg > 0 && (
            <g>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(avg)} y2={y(avg)} className="lx-avg" />
              <text x={W - PAD.r} y={y(avg) - 5} className="lx-axis" textAnchor="end">avg {kShort(avg)}</text>
            </g>
          )}
        </svg>

        {h && hover != null && (
          <div className="lx-tip" style={{ left: `${((PAD.l + hover * slot + slot / 2) / W) * 100}%` }}>
            <p className="lx-tip-h">{dayLabel(h.date)} <b>{kg(h.total)}</b></p>
            {types.map((t, i) => h.byType[t] ? (
              <p key={t}><i style={{ background: COLORS[i] }} />{short(t)} <b>{kg(h.byType[t])}</b></p>
            ) : null)}
          </div>
        )}
      </div>
    </div>
  )
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)))
  const n = raw / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return ''
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}
