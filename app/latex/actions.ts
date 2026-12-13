'use server'

// The Latex form's one action. Re-checks the caller's role on the server:
// Viewers can look but not submit. Rules 1 + 5 are applied inside logLatexUsage.
import { revalidatePath } from 'next/cache'
import { actorName, getCurrentUser, logActivity } from '@/lib/auth'
import { canEdit, canSee } from '@/lib/roles'
import { logLatexUsage, type LogOutcome } from '@/lib/latex'

export async function submitLatexUsage(form: { date: string; shift: string; kg: string; line: string; remarks: string }): Promise<LogOutcome> {
  const me = await getCurrentUser()
  if (!me || !canSee(me.role, '/latex') || !canEdit(me.role)) return { ok: false, message: 'Your role can look at this tab but not add entries.' }
  const out = await logLatexUsage({
    kg: Number(String(form.kg).replace(/[, ]/g, '')),
    date: form.date, shift: form.shift, line: form.line.trim(), remarks: form.remarks.trim(),
    enteredBy: actorName(me), source: 'form',
  })
  if (out.ok) await logActivity(actorName(me), 'Latex usage', `${form.kg} kg on ${form.date}${out.zone === 'yellow' ? ' (waiting for ✅)' : ''}`)
  revalidatePath('/latex')
  return out
}
