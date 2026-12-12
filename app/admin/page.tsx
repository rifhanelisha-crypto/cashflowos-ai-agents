import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { ROLE_HINT, ROLE_LABEL, ROLES, type Role } from '@/lib/roles'
import Stat from '@/app/_components/Stat'
import Empty from '@/app/_components/Empty'
import { InviteForm, UserRowActions } from './AdminControls'

export const dynamic = 'force-dynamic'

type UserRow = { id: number; name: string; email: string; role: Role; status: string; last_login_at: string | null; token_expires_at: string | null }
type LogRow = { id: number; at: string; actor: string; action: string; detail: string | null }

const when = (s: string | null) =>
  s ? new Date(s).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'

const ACTION_LABEL: Record<string, string> = {
  login: 'Logged in', logout: 'Logged out', login_failed: 'Failed login',
  invite: 'Invited', invite_resent: 'Resent invite', invite_accepted: 'Accepted invite',
  reset_link: 'Made reset link', password_reset: 'Reset password',
  role_change: 'Changed role', disable: 'Turned off', enable: 'Turned on',
  approve: 'Approved', reject: 'Rejected',
}
const actionPill = (a: string) =>
  ['login_failed', 'disable', 'reject'].includes(a) ? 'rejected'
  : ['approve', 'invite_accepted', 'enable'].includes(a) ? 'approved'
  : ['invite', 'invite_resent', 'reset_link', 'role_change'].includes(a) ? 'pending' : 'open'

export default async function Admin() {
  const me = await getCurrentUser()
  if (!supabaseConfigured) return <Empty />

  const [usersRes, logRes] = await Promise.all([
    supabase.from('app_users').select('id, name, email, role, status, last_login_at, token_expires_at').order('created_at'),
    supabase.from('activity_log').select('*').order('at', { ascending: false }).limit(60),
  ])
  const users = (usersRes.data ?? []) as UserRow[]
  const log = (logRes.data ?? []) as LogRow[]
  const tableMissing = usersRes.error?.message?.includes('app_users')

  const active = users.filter(u => u.status === 'active').length
  const invited = users.filter(u => u.status === 'invited').length
  const disabled = users.filter(u => u.status === 'disabled').length

  return (
    <>
      <h1 className="ph">Admin 🔑</h1>
      <p className="cap">Who can log in, and what they can see. Only you (Owner) can open this tab.</p>

      {tableMissing ? (
        <div className="empty">The users table isn&apos;t set up yet — run <code>supabase/users.sql</code> in Supabase → SQL Editor.</div>
      ) : (
        <>
          <div className="grid">
            <Stat label="Active users" value={active} sub="can log in now" />
            <Stat label="Pending invites" value={invited} sub="haven't set a password yet" yes={invited > 0} />
            <Stat label="Turned off" value={disabled} sub="locked out" />
          </div>

          <InviteForm roles={ROLES.map(r => ({ value: r, label: ROLE_LABEL[r], hint: ROLE_HINT[r] }))} />

          <p className="rowlabel" style={{ marginTop: 26 }}>Users</p>
          {users.length === 0 ? (
            <div className="empty">No one yet. Invite your first team member above — you can always get in with the owner passcode.</div>
          ) : (
            <table className="tbl admin-users">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last login</th><th></th></tr>
              </thead>
              <tbody>
                {users.map(u => {
                  const expired = u.status === 'invited' && u.token_expires_at && new Date(u.token_expires_at).getTime() < Date.now()
                  return (
                    <tr key={u.id}>
                      <td data-label="Name">{u.name}{me?.id === u.id ? ' (you)' : ''}</td>
                      <td data-label="Email">{u.email}</td>
                      <td data-label="Role">{ROLE_LABEL[u.role]}</td>
                      <td data-label="Status">
                        <span className={`pill ${u.status === 'active' ? 'paid' : u.status === 'invited' ? 'waiting' : 'overdue'}`}>
                          {u.status === 'disabled' ? 'turned off' : expired ? 'invite expired' : u.status}
                        </span>
                      </td>
                      <td data-label="Last login">{when(u.last_login_at)}</td>
                      <td data-label="">
                        <UserRowActions
                          id={u.id} role={u.role} status={u.status} isMe={me?.id === u.id}
                          roles={ROLES.map(r => ({ value: r, label: ROLE_LABEL[r] }))}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          <p className="rowlabel" style={{ marginTop: 28 }}>Activity log</p>
          {log.length === 0 ? (
            <div className="empty">Nothing yet — logins, invites, role changes and approvals show up here.</div>
          ) : (
            <table className="tbl">
              <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
              <tbody>
                {log.map(l => (
                  <tr key={l.id}>
                    <td data-label="When">{when(l.at)}</td>
                    <td data-label="Who">{l.actor}</td>
                    <td data-label="What"><span className={`pill ${actionPill(l.action)}`}>{ACTION_LABEL[l.action] ?? l.action}</span></td>
                    <td data-label="Details">{l.detail ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </>
  )
}
