'use server'

// Admin-tab actions. Every one re-checks that the caller is an Owner, so they
// can't be triggered by anyone else even if they guessed the request.
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { actorName, appOrigin, getCurrentUser, logActivity, newLinkToken } from '@/lib/auth'
import { ROLES, ROLE_LABEL, isAdmin, type Role } from '@/lib/roles'

type Result = { ok: boolean; message: string; link?: string }

async function requireOwner() {
  const me = await getCurrentUser()
  if (!me || !isAdmin(me.role)) throw new Error('Only the Owner can manage users.')
  return me
}

const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as readonly string[]).includes(r)

export async function inviteUser(name: string, email: string, role: string): Promise<Result> {
  const me = await requireOwner()
  name = (name ?? '').trim()
  email = (email ?? '').trim().toLowerCase()
  if (!name) return { ok: false, message: 'Type their name.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: 'That email looks wrong.' }
  if (!isRole(role)) return { ok: false, message: 'Pick a role.' }

  const { data: existing } = await supabase.from('app_users').select('id').eq('email', email).maybeSingle()
  if (existing) return { ok: false, message: 'Someone with that email is already in the list. Use "New link" on their row instead.' }

  const t = newLinkToken()
  const { error } = await supabase.from('app_users').insert({
    name, email, role, status: 'invited',
    token_hash: t.token_hash, token_expires_at: t.token_expires_at,
  })
  if (error) return { ok: false, message: `Couldn't save: ${error.message}` }

  await logActivity(actorName(me), 'invite', `${name} <${email}> as ${ROLE_LABEL[role]}`)
  revalidatePath('/admin')
  return { ok: true, message: `Invite ready for ${name}. Send them this link (works once, for 7 days):`, link: `${await appOrigin()}/invite/${t.token}` }
}

export async function changeRole(id: number, role: string): Promise<Result> {
  const me = await requireOwner()
  if (!isRole(role)) return { ok: false, message: 'Pick a role.' }
  const { data: u } = await supabase.from('app_users').select('name, email, role').eq('id', id).maybeSingle()
  if (!u) return { ok: false, message: 'User not found.' }
  if (u.role === role) return { ok: true, message: 'No change.' }
  const { error } = await supabase.from('app_users').update({ role }).eq('id', id)
  if (error) return { ok: false, message: error.message }
  await logActivity(actorName(me), 'role_change', `${u.name} <${u.email}>: ${ROLE_LABEL[u.role as Role]} → ${ROLE_LABEL[role]}`)
  revalidatePath('/admin')
  return { ok: true, message: `${u.name} is now ${ROLE_LABEL[role]}.` }
}

export async function setDisabled(id: number, disabled: boolean): Promise<Result> {
  const me = await requireOwner()
  if (me.id === id) return { ok: false, message: "You can't turn off your own account." }
  const { data: u } = await supabase.from('app_users').select('name, email, password_hash').eq('id', id).maybeSingle()
  if (!u) return { ok: false, message: 'User not found.' }
  // Re-enabling someone who never set a password puts them back to "invited".
  const status = disabled ? 'disabled' : u.password_hash ? 'active' : 'invited'
  const { error } = await supabase.from('app_users').update({ status }).eq('id', id)
  if (error) return { ok: false, message: error.message }
  await logActivity(actorName(me), disabled ? 'disable' : 'enable', `${u.name} <${u.email}>`)
  revalidatePath('/admin')
  return { ok: true, message: disabled ? `${u.name} is locked out.` : `${u.name} can log in again.` }
}

export async function newPasswordLink(id: number): Promise<Result> {
  const me = await requireOwner()
  const { data: u } = await supabase.from('app_users').select('name, email, status').eq('id', id).maybeSingle()
  if (!u) return { ok: false, message: 'User not found.' }
  if (u.status === 'disabled') return { ok: false, message: 'Turn the account back on first.' }
  const t = newLinkToken()
  const { error } = await supabase.from('app_users')
    .update({ token_hash: t.token_hash, token_expires_at: t.token_expires_at }).eq('id', id)
  if (error) return { ok: false, message: error.message }
  await logActivity(actorName(me), u.status === 'invited' ? 'invite_resent' : 'reset_link', `${u.name} <${u.email}>`)
  revalidatePath('/admin')
  return {
    ok: true,
    message: `${u.status === 'invited' ? 'New invite' : 'Password reset'} link for ${u.name} (works once, for 7 days). Any older link stops working:`,
    link: `${await appOrigin()}/invite/${t.token}`,
  }
}
