'use client'
import { useState } from 'react'

export default function SetPasswordForm({ token }: { token: string }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pw.length < 8) return setError('Use at least 8 characters.')
    if (pw !== pw2) return setError("The two passwords don't match.")
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: pw }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.ok) {
        window.location.href = '/'
        return
      }
      setError(body.reason === 'invalid_link'
        ? 'This link has expired or was already used. Ask the owner for a new one.'
        : "Couldn't save your password. Try again.")
    } catch {
      setError('Something went wrong reaching the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <input className="login-input" type="password" autoComplete="new-password" placeholder="New password"
        value={pw} onChange={e => setPw(e.target.value)} autoFocus />
      <input className="login-input" type="password" autoComplete="new-password" placeholder="Type it again"
        value={pw2} onChange={e => setPw2(e.target.value)} style={{ marginTop: 10 }} />
      {error ? <p className="login-error">{error}</p> : null}
      <button className="btn" type="submit" disabled={busy || !pw || !pw2} style={{ width: '100%', marginTop: 12 }}>
        {busy ? 'Saving…' : 'Set password & log in'}
      </button>
    </form>
  )
}
