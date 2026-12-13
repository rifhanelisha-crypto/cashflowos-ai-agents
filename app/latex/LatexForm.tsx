'use client'
import { useState, useTransition } from 'react'
import { submitLatexUsage } from './actions'

// The daily usage form. Total kg only (the CPD report gives the split by type).
export default function LatexForm({ today, canSubmit }: { today: string; canSubmit: boolean }) {
  const [date, setDate] = useState(today)
  const [shift, setShift] = useState('A')
  const [kg, setKg] = useState('')
  const [line, setLine] = useState('')
  const [remarks, setRemarks] = useState('')
  const [res, setRes] = useState<{ ok: boolean; message: string } | null>(null)
  const [pending, start] = useTransition()

  if (!canSubmit) return <p className="cap">👀 Your role can view latex usage but not add entries.</p>
  return (
    <form
      className="latex-form"
      onSubmit={e => {
        e.preventDefault()
        start(async () => {
          const r = await submitLatexUsage({ date, shift, kg, line, remarks })
          setRes(r)
          if (r.ok) { setKg(''); setLine(''); setRemarks('') }
        })
      }}
    >
      <label>Date<input className="login-input" type="date" max={today} value={date} onChange={e => setDate(e.target.value)} required /></label>
      <label>Shift
        <select className="login-input" value={shift} onChange={e => setShift(e.target.value)}>
          <option value="A">A (7am–7pm)</option><option value="B">B (7pm–7am)</option>
        </select>
      </label>
      <label>Latex used (kg)<input className="login-input" inputMode="decimal" placeholder="e.g. 48000" value={kg} onChange={e => setKg(e.target.value)} required /></label>
      <label>Line / machine<input className="login-input" placeholder="e.g. 64" value={line} onChange={e => setLine(e.target.value)} /></label>
      <label className="wide">Remarks<input className="login-input" placeholder="optional" value={remarks} onChange={e => setRemarks(e.target.value)} /></label>
      <button className="btn" disabled={pending || !kg}>{pending ? 'Saving…' : 'Save usage'}</button>
      {res && <div className={`admin-result${res.ok ? '' : ' bad'} wide`}><p>{res.message}</p></div>}
    </form>
  )
}
