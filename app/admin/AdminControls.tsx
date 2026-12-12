'use client'
import { useState, useTransition } from 'react'
import { changeRole, inviteUser, newPasswordLink, setDisabled } from './actions'

type Opt = { value: string; label: string; hint?: string }
type Result = { ok: boolean; message: string; link?: string }

// Shows the outcome of an action; for invite/reset links, a copy button too.
function ResultBox({ r }: { r: Result | null }) {
  const [copied, setCopied] = useState(false)
  if (!r) return null
  return (
    <div className={`admin-result${r.ok ? '' : ' bad'}`}>
      <p>{r.message}</p>
      {r.link && (
        <div className="admin-link">
          <input readOnly value={r.link} onFocus={e => e.currentTarget.select()} />
          <button type="button" className="btn" onClick={async () => {
            try { await navigator.clipboard.writeText(r.link!); setCopied(true) } catch { /* select manually */ }
          }}>{copied ? 'Copied ✓' : 'Copy link'}</button>
        </div>
      )}
    </div>
  )
}

export function InviteForm({ roles }: { roles: Opt[] }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('staff')
  const [result, setResult] = useState<Result | null>(null)
  const [pending, start] = useTransition()
  const hint = roles.find(r => r.value === role)?.hint

  return (
    <div className="panel admin-invite">
      <p className="panel-title">➕ Invite someone</p>
      <form
        className="admin-form"
        onSubmit={e => {
          e.preventDefault()
          start(async () => {
            const r = await inviteUser(name, email, role).catch(() => ({ ok: false, message: 'Something went wrong — try again.' }))
            setResult(r)
            if (r.ok) { setName(''); setEmail('') }
          })
        }}
      >
        <input className="login-input" placeholder="Name" value={name} onChange={e => setName(e.target.value)} />
        <input className="login-input" type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
        <select className="login-input" value={role} onChange={e => setRole(e.target.value)}>
          {roles.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        <button className="btn" disabled={pending || !name || !email}>{pending ? 'Creating…' : 'Create invite link'}</button>
      </form>
      {hint && <p className="admin-hint">{roles.find(r => r.value === role)?.label} can see: {hint}</p>}
      <ResultBox r={result} />
    </div>
  )
}

export function UserRowActions({ id, role, status, isMe, roles }: { id: number; role: string; status: string; isMe: boolean; roles: Opt[] }) {
  const [result, setResult] = useState<Result | null>(null)
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<Result>) =>
    start(async () => setResult(await fn().catch(() => ({ ok: false, message: 'Something went wrong — try again.' }))))

  return (
    <div className="admin-actions">
      <div className="btnrow">
        <select className="admin-select" value={role} disabled={pending}
          onChange={e => run(() => changeRole(id, e.target.value))} aria-label="Role">
          {roles.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        {status !== 'disabled' && (
          <button className="btn ghost sm" disabled={pending} onClick={() => run(() => newPasswordLink(id))}>
            {status === 'invited' ? 'New invite link' : 'Reset password'}
          </button>
        )}
        {!isMe && (
          status === 'disabled'
            ? <button className="btn ghost sm" disabled={pending} onClick={() => run(() => setDisabled(id, false))}>Turn on</button>
            : <button className="btn danger sm" disabled={pending}
                onClick={() => { if (confirm('Lock this person out now?')) run(() => setDisabled(id, true)) }}>Turn off</button>
        )}
      </div>
      <ResultBox r={result} />
    </div>
  )
}
