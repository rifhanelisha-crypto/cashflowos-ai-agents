import 'server-only'
import { supabase } from './supabase'
import { logRun } from './runs'
import type { CpdDay } from './latex'

// The Latex Usage agent's EXECUTORS (registered in agents/registry.ts). Kept apart
// from lib/latex.ts so the registry doesn't import the approval engine (no cycle).
const myToday = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
const sum = (o: Record<string, number>) => Object.values(o ?? {}).reduce((s, n) => s + (Number(n) || 0), 0)

// latex-log: insert one usage entry. Returns record_id so /undo can reverse it.
export async function latexLog(agentKey: string, p: any) {
  const kg = Number(p?.kg_used)
  if (!Number.isFinite(kg) || kg <= 0) throw new Error('kg must be more than 0')
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(p?.date)) ? String(p.date) : myToday()
  const shift = p?.shift ? String(p.shift).slice(0, 10) : null
  const { data, error } = await supabase.from('records').insert({
    title: `Latex used ${date}${shift ? ` (Shift ${shift})` : ''}`,
    status: 'logged', amount: 0, category: 'latex_usage', due_date: date,
    notes: p?.remarks ? String(p.remarks).slice(0, 300) : null,
    meta: { kind: 'entry', kg_used: kg, shift, line: p?.line ? String(p.line).slice(0, 40) : null,
      entered_by: String(p?.entered_by || 'unknown').slice(0, 60), source: p?.source === 'telegram' ? 'telegram' : 'form' },
  }).select('id')
  if (error) throw new Error(`could not save: ${error.message}`)
  const result = { kind: 'latex_logged', record_id: data?.[0]?.id ?? null, date, kg }
  await logRun(agentKey, 'ok', result)
  return result
}

// latex-edit: change the kg (and note) of an existing entry. No record_id in the
// result on purpose, so /undo won't post a reversal for an edit.
export async function latexEdit(agentKey: string, p: any) {
  const id = Number(p?.record_id), kg = Number(p?.kg_used)
  if (!Number.isFinite(id) || !Number.isFinite(kg) || kg <= 0) throw new Error('needs record_id and kg')
  const { data: rows, error } = await supabase.from('records').select('id, meta, category, due_date').eq('id', id)
  const row = rows?.[0]
  if (error || !row || row.category !== 'latex_usage') throw new Error(`no latex entry #${id}`)
  const meta = { ...(row.meta || {}), kg_used: kg, edited_from: row.meta?.kg_used ?? null, edited_by: p?.edited_by ?? null }
  const { error: upErr } = await supabase.from('records').update({ meta }).eq('id', id)
  if (upErr) throw new Error(`could not update: ${upErr.message}`)
  const result = { kind: 'latex_edited', id, date: row.due_date, from: row.meta?.kg_used ?? null, kg }
  await logRun(agentKey, 'ok', result)
  return result
}

// latex-report: file one day from the CPD report. If form entries exist for that
// day, they're marked 'replaced' (only ever reached after your ✅ when they disagree).
export async function latexReport(agentKey: string, p: any) {
  const d: CpdDay = p?.day
  if (!d?.date) throw new Error('no report day')
  const replaceIds: number[] = (p?.replace_ids ?? []).map(Number).filter(Number.isFinite)
  if (replaceIds.length) {
    const { error } = await supabase.from('records').update({ status: 'replaced' }).in('id', replaceIds).eq('category', 'latex_usage')
    if (error) throw new Error(`could not mark old entries replaced: ${error.message}`)
  }
  const kg = sum(d.byType), stock = sum(d.stockByType)
  const { data, error } = await supabase.from('records').insert({
    title: `Latex used ${d.date} (CPD report)`, status: 'logged', amount: 0, category: 'latex_usage', due_date: d.date,
    notes: 'From the CPD daily report P6 (Gmail)',
    meta: { kind: 'report', kg_used: kg, by_type: d.byType, stock_kg: stock, stock_by_type: d.stockByType,
      shift: d.shift, gmail_message_id: p?.gmail_message_id ?? null, source: 'cpd-report', replaced_ids: replaceIds },
  }).select('id')
  if (error) throw new Error(`could not save the report day: ${error.message}`)
  const result = { kind: 'latex_report', record_id: data?.[0]?.id ?? null, date: d.date, kg, stock, replaced: replaceIds.length }
  await logRun(agentKey, 'ok', result)
  return result
}

