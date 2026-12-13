import 'server-only'
import { supabase, supabaseConfigured } from './supabase'
import { propose, proposeAndNotify, runAutopilot } from './actions'
import { ODD_FACTOR, AVERAGE_DAYS, LATEX_TYPES } from './latex-rules'

// The Latex Usage agent's brain (rules live in lib/latex-rules.ts).
// Storage: the ONE records table, category 'latex_usage', amount 0 (it's kg, not RM).
//   meta.kind 'report' = one day from the CPD daily report (Gmail), the source of truth
//   meta.kind 'entry'  = one manual form / Telegram entry
// A day's total = its report if there is one, else the sum of its entries.

export type LatexRow = {
  id: number; title: string; status: string; due_date: string | null; notes: string | null
  meta: any; created_at: string
}
export type LatexDay = {
  date: string; kg: number; source: 'report' | 'form'; byType: Record<string, number>
  stockKg: number | null; entries: LatexRow[]; reportId: number | null
}
export type CpdDay = {
  date: string; shift: string | null
  byType: Record<string, number>; stockByType: Record<string, number>
}

export const myToday = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
export const kgFmt = (n: number) => `${Math.round(n).toLocaleString('en-MY')} kg`
const DEAD = new Set(['reversed', 'replaced'])
const sum = (o: Record<string, number>) => Object.values(o).reduce((s, n) => s + (Number(n) || 0), 0)

export async function getLatexRows(): Promise<LatexRow[]> {
  if (!supabaseConfigured) return []
  const { data, error } = await supabase.from('records')
    .select('id, title, status, due_date, notes, meta, created_at')
    .eq('category', 'latex_usage').order('due_date', { ascending: false }).limit(2000)
  if (error) { console.warn('[CFO] latex read failed:', error.message); return [] }
  return (data ?? []) as LatexRow[]
}

// Live rows only: drops reversals, replaced entries, and anything an /undo reversed.
export function liveRows(rows: LatexRow[]): LatexRow[] {
  const undone = new Set(rows.map(r => r.meta?.reverses_record_id).filter(Boolean).map(Number))
  return rows.filter(r => !DEAD.has(r.status) && !undone.has(r.id) && !r.meta?.reverses_record_id)
}

export function toDays(rows: LatexRow[]): LatexDay[] {
  const by = new Map<string, LatexRow[]>()
  for (const r of liveRows(rows)) {
    if (!r.due_date) continue
    by.set(r.due_date, [...(by.get(r.due_date) ?? []), r])
  }
  const days: LatexDay[] = []
  for (const [date, rs] of by) {
    const report = rs.find(r => r.meta?.kind === 'report')
    const entries = rs.filter(r => r.meta?.kind === 'entry')
    if (report) {
      days.push({ date, kg: Number(report.meta?.kg_used) || 0, source: 'report', byType: report.meta?.by_type ?? {},
        stockKg: Number(report.meta?.stock_kg) || null, entries, reportId: report.id })
    } else {
      days.push({ date, kg: entries.reduce((s, e) => s + (Number(e.meta?.kg_used) || 0), 0), source: 'form', byType: {},
        stockKg: null, entries, reportId: null })
    }
  }
  return days.sort((a, b) => b.date.localeCompare(a.date))
}

export function stats(days: LatexDay[], rows: LatexRow[] = []) {
  const recent = days.filter(d => d.kg > 0).slice(0, AVERAGE_DAYS)
  const avg = recent.length ? recent.reduce((s, d) => s + d.kg, 0) / recent.length : 0
  // Stock left = the newest report's stock, minus form usage logged after it.
  const lastReport = days.find(d => d.source === 'report' && d.stockKg)
  const usedSince = lastReport ? days.filter(d => d.date > lastReport.date).reduce((s, d) => s + d.kg, 0) : 0
  const stock = lastReport ? Math.max(0, (lastReport.stockKg ?? 0) - usedSince) : null
  const stockByType: Record<string, number> = rows.find(r => r.id === lastReport?.reportId)?.meta?.stock_by_type ?? {}
  const cover = stock != null && avg > 0 ? stock / avg : null
  return { avg, stock, stockAsOf: lastReport?.date ?? null, cover, latest: days[0] ?? null, stockByType }
}

export async function loadLatex() {
  const rows = await getLatexRows()
  const days = toDays(rows)
  return { rows, days, ...stats(days, rows) }
}

// ---- Front door: the form + Telegram both call this ------------------------
// Rule 1 🟢 save (with /undo) · Rule 5 🟡 if the day goes over ODD_FACTOR× average.
export type LogInput = { kg: number; date?: string; shift?: string; line?: string; remarks?: string; enteredBy: string; source: 'form' | 'telegram' }
export type LogOutcome = { ok: boolean; zone?: 'green' | 'yellow'; message: string; actionId?: number }

export async function logLatexUsage(input: LogInput): Promise<LogOutcome> {
  if (!supabaseConfigured) return { ok: false, message: 'Not connected to the database yet.' }
  const kg = Math.round(Number(input.kg) * 10) / 10
  if (!Number.isFinite(kg) || kg <= 0) return { ok: false, message: 'Type the kg used (a number above 0).' }
  if (kg > 1_000_000) return { ok: false, message: 'That is over 1,000,000 kg. Check the number.' }
  const today = myToday()
  const date = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : today
  if (date > today) return { ok: false, message: 'That date is in the future.' }

  const { days, avg } = await loadLatex()
  const day = days.find(d => d.date === date)
  const dayTotal = (day?.kg ?? 0) + kg
  const payload = { kg_used: kg, date, shift: input.shift || null, line: input.line || null, remarks: input.remarks || null,
    entered_by: input.enteredBy, source: input.source, idempotencyKey: `latex:${date}:${input.enteredBy}:${kg}:${Date.now()}` }

  if (avg > 0 && dayTotal > ODD_FACTOR * avg) {
    const text = `🧪 <b>Latex entry needs your ✅</b>\n${kgFmt(kg)} on ${date}${input.shift ? ` · Shift ${input.shift}` : ''}${input.line ? ` · Line ${input.line}` : ''}\n` +
      `That makes the day ${kgFmt(dayTotal)}, over ${ODD_FACTOR}× your ${AVERAGE_DAYS}-day average (${kgFmt(avg)}).\nFrom: ${input.enteredBy}`
    const owner = process.env.OWNER_CHAT_ID?.trim()
    const row = owner
      ? await proposeAndNotify({ agentKey: 'latex-log', idempotencyKey: payload.idempotencyKey, payload, chatId: owner, text, expiresInH: 72 })
      : await propose({ agentKey: 'latex-log', idempotencyKey: payload.idempotencyKey, payload, expiresInH: 72 })
    return { ok: true, zone: 'yellow', actionId: row?.id,
      message: `🟡 ${kgFmt(kg)} makes ${date} ${kgFmt(dayTotal)}, over ${ODD_FACTOR}× the average (${kgFmt(avg)}). Sent for approval; it saves once the Owner or a Manager taps ✅.` }
  }
  const done = await runAutopilot('latex-log', payload)
  if (!done) return { ok: false, message: 'Could not save that. Try again in a moment.' }
  return { ok: true, zone: 'green', actionId: done.row.id,
    message: `🟢 Saved ${kgFmt(kg)} for ${date}. Day total now ${kgFmt(dayTotal)}.` }
}

// Rule 6 🟡: change a past day's entry. Today's own entries change straight away.
export async function editLatexEntry(args: { date: string; kg: number; by: string; chatId?: string }): Promise<LogOutcome> {
  const { rows } = await loadLatex()
  const entries = liveRows(rows).filter(r => r.due_date === args.date && r.meta?.kind === 'entry')
  if (!entries.length) return { ok: false, message: `No form entry on ${args.date} to change.${liveRows(rows).some(r => r.due_date === args.date) ? ' That day comes from the CPD report; a new report replaces it.' : ''}` }
  if (entries.length > 1) return { ok: false, message: `${args.date} has ${entries.length} entries. Change them in the Latex tab, or tell me which (by kg).` }
  const e = entries[0]
  const payload = { record_id: e.id, kg_used: args.kg, edited_by: args.by, idempotencyKey: `latex-edit:${e.id}:${args.kg}` }
  if (args.date === myToday()) {
    const done = await runAutopilot('latex-edit', payload)
    return done ? { ok: true, zone: 'green', message: `🟢 Changed today's entry from ${kgFmt(e.meta?.kg_used)} to ${kgFmt(args.kg)}.` } : { ok: false, message: 'Could not change it.' }
  }
  const chat = args.chatId || process.env.OWNER_CHAT_ID?.trim()
  const text = `🧪 <b>Change a past latex entry?</b>\n${args.date}: ${kgFmt(e.meta?.kg_used)} → ${kgFmt(args.kg)}\nAsked by: ${args.by}`
  const row = chat ? await proposeAndNotify({ agentKey: 'latex-edit', idempotencyKey: payload.idempotencyKey, payload, chatId: chat, text })
                   : await propose({ agentKey: 'latex-edit', idempotencyKey: payload.idempotencyKey, payload })
  return { ok: true, zone: 'yellow', actionId: row?.id, message: `🟡 Changing a past day needs a ✅. Sent for approval.` }
}

// ---- The CPD report import (cron, or a one-off) ----------------------------
// Rule 1 🟢 a new day files itself · Rule 7 🟡 if form entries exist and differ by >5%.
export async function importCpdDays(days: CpdDay[], gmailMessageId: string | null, ownerChatId?: string) {
  const { rows } = await loadLatex()
  const live = liveRows(rows)
  const filed: string[] = [], asked: string[] = [], skipped: string[] = []
  for (const d of days) {
    if (live.some(r => r.due_date === d.date && r.meta?.kind === 'report')) { skipped.push(d.date); continue }
    const entries = live.filter(r => r.due_date === d.date && r.meta?.kind === 'entry')
    const formKg = entries.reduce((s, e) => s + (Number(e.meta?.kg_used) || 0), 0)
    const kg = sum(d.byType)
    const payload = { day: d, gmail_message_id: gmailMessageId, replace_ids: entries.map(e => e.id),
      idempotencyKey: `cpd:${d.date}:${gmailMessageId ?? 'manual'}` }
    const disagrees = entries.length > 0 && Math.abs(kg - formKg) > 0.05 * Math.max(kg, formKg)
    if (disagrees) {
      const text = `🧪 <b>CPD report disagrees with the form</b>\n${d.date}: form says ${kgFmt(formKg)}, report says ${kgFmt(kg)}.\nReplace the form figures with the report?`
      const row = ownerChatId
        ? await proposeAndNotify({ agentKey: 'latex-report', idempotencyKey: payload.idempotencyKey, payload, chatId: ownerChatId, text, expiresInH: 72 })
        : await propose({ agentKey: 'latex-report', idempotencyKey: payload.idempotencyKey, payload, expiresInH: 72 })
      if (row) asked.push(d.date)
    } else {
      const done = await runAutopilot('latex-report', payload)
      if (done) filed.push(d.date)
    }
  }
  return { filed, asked, skipped }
}

// ---- The 6pm Telegram summary (rules 3 + 4) -------------------------------
export async function latexEveningText(): Promise<string> {
  const { days, avg, stock, stockAsOf, cover } = await loadLatex()
  const today = myToday()
  const t = days.find(d => d.date === today)
  const latest = days[0]
  const lines = [`🧪 <b>Latex usage</b> · ${new Date(today + 'T00:00:00Z').toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })}`]
  if (t && t.kg > 0) {
    const pct = avg > 0 ? Math.round(((t.kg - avg) / avg) * 100) : 0
    lines.push(`Used today: <b>${kgFmt(t.kg)}</b> ${avg > 0 ? `(${pct >= 0 ? '+' : ''}${pct}% vs ${AVERAGE_DAYS}-day avg ${kgFmt(avg)})` : ''}`)
    const split = Object.entries(t.byType).filter(([, v]) => v > 0)
    if (split.length) lines.push(split.map(([k, v]) => `• ${k}: ${kgFmt(v)}`).join('\n'))
  } else {
    lines.push(`⏰ <b>Today's usage isn't in yet.</b> Fill the form in the Latex tab, or reply e.g. "used 48,000 kg latex today shift A".`)
    if (latest) lines.push(`Last entry: ${latest.date}, ${kgFmt(latest.kg)}.`)
  }
  if (stock != null) lines.push(`📦 Stock left: <b>${kgFmt(stock)}</b>${cover ? ` · about <b>${cover.toFixed(1)} days</b> of cover` : ''} (report ${stockAsOf})`)
  lines.push(`\nRules: /latexrules`)
  return lines.join('\n')
}

export const LATEX_TYPE_LIST = LATEX_TYPES
