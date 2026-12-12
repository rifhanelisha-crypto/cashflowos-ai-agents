'use client'
import { useState } from 'react'
import Mascot from '@/app/_components/Mascot'

// The lock screen. Staff log in with email + password; the Owner can also use
// the passcode (owner key). Excluded from the login gate in proxy.ts.
export default function Login() {
  const [mode, setMode] = useState<'email' | 'passcode'>('email')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'email' ? { email, password } : { passcode }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.ok) {
        window.location.href = '/'
        return
      }
      if (body.reason === 'no_passcode_set') setError("No passcode is set yet, so there's nothing to unlock — just open the app.")
      else if (body.reason === 'disabled') setError('This account has been turned off. Ask the owner to switch it back on.')
      else if (body.reason === 'wrong_passcode') setError("That passcode didn't match. Try again.")
      else setError("That email and password didn't match. Try again, or ask the owner for a reset link.")
    } catch {
      setError('Something went wrong reaching the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const ready = mode === 'email' ? email && password : passcode

  return (
    <div className="login-wrap">
      <div className="login-stack">
      <Mascot mood={error ? 'worried' : 'wave'} size={104} say={error ? 'Hmm, that didn\'t work…' : 'Hi! Welcome back 👋'} />
      <form className="login-card" onSubmit={submit}>
        <div className="brand" style={{ marginBottom: 8 }}>
          <img className="logo" src="/icons/logo.svg" alt="" /> Elisha
        </div>
        <h1 className="ph" style={{ fontSize: 18 }}>{mode === 'email' ? 'Log in' : 'Owner passcode'}</h1>
        <p className="cap" style={{ margin: '4px 0 16px' }}>
          {mode === 'email' ? 'Use the email and password you set up from your invite link.' : 'The owner key — full access to everything.'}
        </p>

        {mode === 'email' ? (
          <>
            <input className="login-input" type="email" autoComplete="username" placeholder="Email"
              value={email} onChange={e => setEmail(e.target.value)} autoFocus />
            <input className="login-input" type="password" autoComplete="current-password" placeholder="Password"
              value={password} onChange={e => setPassword(e.target.value)} style={{ marginTop: 10 }} />
          </>
        ) : (
          <input className="login-input" type="password" autoComplete="current-password" placeholder="Passcode"
            value={passcode} onChange={e => setPasscode(e.target.value)} autoFocus />
        )}

        {error ? <p className="login-error">{error}</p> : null}
        <button className="btn" type="submit" disabled={busy || !ready} style={{ width: '100%', marginTop: 12 }}>
          {busy ? 'Checking…' : mode === 'email' ? 'Log in' : 'Unlock'}
        </button>
        <button type="button" className="login-switch"
          onClick={() => { setMode(mode === 'email' ? 'passcode' : 'email'); setError('') }}>
          {mode === 'email' ? 'Owner? Use the passcode instead' : '← Log in with email instead'}
        </button>
      </form>
      </div>
    </div>
  )
}
