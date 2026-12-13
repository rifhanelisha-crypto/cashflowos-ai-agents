// The agent registry — the ONE place the app learns which robots exist.
//
// Two exports:
//   • AGENTS    — metadata for the "AI Employees" tab (label, emoji, autonomy note).
//   • EXECUTORS — the deterministic run() for each agent. 🔒 These are what
//                 actually write rows / file docs. The HITL engine (lib/actions.ts)
//                 calls EXECUTORS[agent_key] AFTER a proposal is approved (or on
//                 the 🟢 autopilot path). Right now they are safe stubs — Phase B
//                 (HITL) and Phase C (Vault/Expense) fill in the real bodies.
//
// 👉 To add YOUR OWN agent: copy agents/_template into agents/<name>, fill the 4
//    knobs, then add ONE line to AGENTS below (and one to EXECUTORS if it acts).

export type AgentMeta = {
  key: string
  label: string
  emoji: string
  autonomyNote: string   // one line describing where its 🟢/🟡 dial sits
}

// Order here = order shown on the AI Employees tab.
export const AGENTS: AgentMeta[] = [
  // ---- Ships wired ----
  {
    key: 'vault',
    label: 'The Vault',
    emoji: '📸',
    autonomyNote: 'Photo in → files the receipt/doc. 🟢 auto-files small ones, 🟡 asks on big or unclear ones.',
  },
  {
    key: 'expense',
    label: 'Expense Filer',
    emoji: '🧾',
    autonomyNote: '🟢 auto-files spend at or under the threshold, 🟡 asks first above it (the autonomy dial).',
  },
  {
    key: 'jarvis',
    label: 'Jarvis',
    emoji: '🤖',
    autonomyNote: 'Read-only Q&A over your numbers on Telegram. Answers only — never acts on money.',
  },
  {
    key: 'add-subscription',
    label: 'Subscription Spotter',
    emoji: '🔁',
    autonomyNote: '🟡 Daily: spots charges that repeat monthly and asks to add them to your subscription list.',
  },
  {
    key: 'renewal-reminder',
    label: 'Renewal Reminder',
    emoji: '🔔',
    autonomyNote: '🟢 Daily: 3 days before a listed subscription renews, adds a reminder task and pings you.',
  },
  {
    key: 'mark-claimed',
    label: 'Work Claims',
    emoji: '💼',
    autonomyNote: '🟡 On request: marks Hartalega work receipts claimed / reimbursed, after your YES.',
  },
  {
    key: 'latex-log',
    label: 'Latex Usage',
    emoji: '🧪',
    autonomyNote: '🟢 Saves daily latex usage (form, Telegram or the CPD report) and pings you at 6pm. 🟡 Asks before an odd day (over 2× average) or changing a past day.',
  },
  // ---- Gallery placeholders (fill from agents/gallery/*.md; all DRAFT-only) ----
  {
    key: 'overdue-invoice',
    label: 'Overdue-Invoice Chaser',
    emoji: '💸',
    autonomyNote: '🟡 Daily: drafts a chase for invoices unpaid > 7 days. You send it.',
  },
  {
    key: 'cold-lead',
    label: 'Cold-Lead Follow-up',
    emoji: '🎯',
    autonomyNote: '🟡 Daily: drafts a nudge for leads quiet > 3 days. You send it.',
  },
  {
    key: 'content-approval',
    label: 'Content Approval',
    emoji: '📅',
    autonomyNote: '🟡 On new draft: asks before anything is published.',
  },
  {
    key: 'leave-claim',
    label: 'Leave / Claim Approval',
    emoji: '🗂️',
    autonomyNote: '🟡 On submit: always asks — HR sign-off never runs on its own.',
  },
  {
    key: 'renewal-nudge',
    label: 'Renewal Nudge',
    emoji: '🔁',
    autonomyNote: '🟡 Daily: drafts a reminder for policies/subscriptions expiring within 30 days.',
  },
  {
    key: 'viewing-followup',
    label: 'Viewing Follow-up',
    emoji: '🏠',
    autonomyNote: '🟡 After a viewing: drafts the follow-up. You send it.',
  },
]

// ------------------------------------------------------------
// EXECUTORS — deterministic, idempotent action runners.
//
// 🔒 Don't edit the CALL SHAPE — the HITL engine depends on it:
//    (payload) => Promise<any>   (the returned value is stored as the audit result)
//
// An executor is the ONLY thing that can actually "do" the action. It runs exactly
// ONCE, AFTER a YES or the 🟢 autopilot claim (the CAS in lib/actions.ts guarantees
// once-only). It is deterministic: same payload in → same rows out. Nothing in here
// sends to a customer, moves money, or deletes a row — the 🔴 NEVER-zone code
// simply does not live here. That's the whole safety guarantee.
//
// Two executor shapes ship:
//   • fileReceipt — writes a records row (+ a vault_files row when a photo was
//     uploaded) for the Vault/Expense agents.
//   • draftOnly   — hands back a DRAFT for a human to send (the gallery agents).
//     Note: no network call, nothing leaves the building.
// ------------------------------------------------------------
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { logRun } from '@/lib/runs'
import { latexLog, latexEdit, latexReport } from '@/lib/latex-exec'

export type Executor = (payload: any) => Promise<any>

// ---- fileReceipt: the Vault/Expense write ----------------------------------
// Files a receipt/doc into the ONE `records` table. A receipt with a real amount
// becomes a `cash_out` row (money going out); anything else becomes a `doc`. If the
// payload carries a photo's sha256, we also write the `vault_files` row and link it
// back — the sha256 UNIQUE constraint makes that write idempotent (same photo twice
// = same hash = no duplicate). The returned result includes `record_id` so /undo
// can post a reversal later.
async function fileReceipt(agentKey: string, payload: any): Promise<any> {
  if (!supabaseConfigured) throw new Error('Supabase not configured — cannot file this yet.')

  const kind = String(payload?.kind || 'receipt').toLowerCase()
  const rawAmount = Number(payload?.amount)
  const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 0
  const isExpense = kind !== 'doc' && amount > 0
  const merchant = (payload?.merchant || '').toString().trim()
  const catCol = isExpense ? 'cash_out' : 'doc'
  const label = payload?.category || (isExpense ? 'expense' : 'document')
  const title = isExpense
    ? `${merchant || 'Receipt'} — ${label}`
    : `${merchant || payload?.title || 'Document'}`

  // 1) The business-spine row.
  const { data: recRows, error: recErr } = await supabase
    .from('records')
    .insert({
      title,
      status: 'filed',
      amount: isExpense ? amount : 0,
      category: catCol,
      due_date: payload?.date || null,
      notes: payload?.note || (payload?.auto ? 'Auto-filed by the Vault 🤖' : 'Filed by the Vault 🤖'),
      meta: {
        merchant: merchant || undefined,
        category: payload?.category || undefined,
        auto_filed: !!payload?.auto,
        source: 'vault',
        sha256: payload?.sha256 || undefined,
        scope: payload?.scope || undefined,          // 🏠 personal | 💼 work (rule 2)
        ...(payload?.extra_meta || {}),              // e.g. Gmail id, currency, FX rate
      },
    })
    .select()
  if (recErr) throw new Error(`could not file the record: ${recErr.message}`)
  const recordId = recRows?.[0]?.id ?? null

  // 2) The vault_files row (only when a photo/document was actually uploaded).
  //    Idempotent via the sha256 UNIQUE constraint — a replayed file is ignored.
  let vaultFiled = false
  if (payload?.sha256) {
    const { data: vfRows, error: vfErr } = await supabase
      .from('vault_files')
      .upsert(
        {
          sha256: payload.sha256,
          storage_path: payload.storage_path || null,
          mime: payload.mime || null,
          size_bytes: payload.size_bytes ?? null,
          uploaded_by_chat_id: payload.uploaded_by_chat_id ?? null,
          record_id: recordId,
        },
        { onConflict: 'sha256', ignoreDuplicates: true },
      )
      .select()
    if (vfErr) console.error('[CFO] vault_files write failed:', vfErr.message)
    vaultFiled = !!(vfRows && vfRows.length)
  }

  const result = {
    kind: catCol === 'cash_out' ? 'expense' : 'doc',
    record_id: recordId,
    title,
    amount: isExpense ? amount : 0,
    category: label,
    vault_filed: vaultFiled,
    scope: payload?.scope || null,
    filed_at: new Date().toISOString(),
  }
  await logRun(agentKey, 'ok', result)
  return result
}

// ---- writeRecord: the bot ACTION-tool write (V2) ---------------------------
// The Jarvis action tools (add task / add lead / log cash-in / mark invoice paid /
// update lead stage) all funnel through here — AFTER a 🟡 approval or a 🟢 autopilot
// claim (the CAS in lib/actions.ts guarantees once-only). Two shapes:
//   • op:'insert' → writes a new `records` row and returns record_id (so /undo can
//     post a reversal exactly like a filed receipt).
//   • op:'update' → flips a status (+ optional meta) on an existing row (mark paid,
//     move a lead stage). Idempotent: setting an already-'paid' row to 'paid' is a
//     no-op net change.
// Nothing here sends a message, moves money, or deletes — the 🔴 NEVER zone does not
// live here, same guarantee as fileReceipt/draftOnly.
async function writeRecord(agentKey: string, payload: any): Promise<any> {
  if (!supabaseConfigured) throw new Error('Supabase not configured — cannot write this yet.')
  const op = String(payload?.op || 'insert')

  if (op === 'update') {
    const recordId = Number(payload?.record_id)
    if (!Number.isFinite(recordId)) throw new Error('update needs a numeric record_id')
    const patch: Record<string, any> = {}
    if (payload?.status != null) patch.status = String(payload.status)
    if (payload?.meta && typeof payload.meta === 'object') patch.meta = payload.meta
    if (Object.keys(patch).length === 0) throw new Error('nothing to update')
    const { data, error } = await supabase.from('records').update(patch).eq('id', recordId).select()
    if (error) throw new Error(`could not update the record: ${error.message}`)
    const row = data?.[0]
    if (!row) throw new Error(`no record #${recordId} to update`)
    const result = {
      kind: 'record_updated',
      record_id: recordId,
      title: row.title,
      status: row.status,
      category: row.category,
    }
    await logRun(agentKey, 'ok', result)
    return result
  }

  // op:'insert' — a new business row (task / lead / cash_in).
  const title = String(payload?.title || '').trim() || 'Untitled'
  const category = String(payload?.category || 'task')
  const rawAmount = Number(payload?.amount)
  const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 0
  const { data, error } = await supabase
    .from('records')
    .insert({
      title,
      status: String(payload?.status || 'open'),
      amount,
      category,
      due_date: payload?.due_date || null,
      notes: payload?.note || 'Added via Jarvis 🤖',
      meta: { ...(payload?.meta || {}), source: 'jarvis' },
    })
    .select()
  if (error) throw new Error(`could not add the ${category}: ${error.message}`)
  const recordId = data?.[0]?.id ?? null
  const result = { kind: 'record_created', record_id: recordId, title, category, amount }
  await logRun(agentKey, 'ok', result)
  return result
}

// ---- patchMeta: tag or claim-status changes (rules 2 and 7) ----------------
// Merges a few keys into meta on existing Cash Out rows, reading each row fresh at
// execution time. It never changes an amount, never deletes. Its result carries NO
// record_id on purpose, so /undo can't mistake it for a new row and post a reversal.
async function patchMeta(agentKey: string, payload: any): Promise<any> {
  if (!supabaseConfigured) throw new Error('Supabase not configured — cannot update this yet.')
  const ids: number[] = (payload?.record_ids || []).map(Number).filter(Number.isFinite)
  const patch = payload?.meta_patch && typeof payload.meta_patch === 'object' ? payload.meta_patch : null
  if (!ids.length || !patch) throw new Error('nothing to update')
  const { data: rows, error } = await supabase.from('records').select('id, title, meta, category').in('id', ids)
  if (error) throw new Error(`could not read the records: ${error.message}`)
  const titles: string[] = []
  for (const r of rows ?? []) {
    if (r.category !== 'cash_out') continue
    const { error: upErr } = await supabase.from('records').update({ meta: { ...(r.meta || {}), ...patch } }).eq('id', r.id)
    if (upErr) throw new Error(`could not update #${r.id}: ${upErr.message}`)
    titles.push(r.title)
  }
  const result = { kind: 'meta_patched', updated: titles.length, titles, patch }
  await logRun(agentKey, 'ok', result)
  return result
}

// ---- draftOnly: the gallery agents ----------------------------------------
// Produces a DRAFT the human reads and sends. There is deliberately no send here —
// customer-facing messages are 🔴 NEVER-zone. Returns the draft; logs the run.
async function draftOnly(agentKey: string, payload: any): Promise<any> {
  const result = {
    kind: 'draft' as const,
    channel: payload?.channel || 'manual',
    text: (payload?.text || '').toString().trim() || '(no draft text was provided)',
    ready_to_send: false as const, // always false — the robot never sends. You do.
    drafted_at: new Date().toISOString(),
  }
  await logRun(agentKey, 'ok', { drafted: true, channel: result.channel })
  return result
}

export const EXECUTORS: Record<string, Executor> = {
  // The two that write money/docs (Vault = the photo pipeline, Expense = its
  // threshold specialisation). Both file into the ONE records table.
  vault: (p) => fileReceipt('vault', p),
  expense: (p) => fileReceipt('expense', p),
  // The Jarvis bot ACTION tools (V2) — all write through writeRecord, all pass the
  // same CAS/approval funnel. 🟢 add-task/add-lead autopilot; 🟡 the rest ask first.
  'add-task': (p) => writeRecord('add-task', p),
  'add-lead': (p) => writeRecord('add-lead', p),
  'log-cash-in': (p) => writeRecord('log-cash-in', p),
  'mark-paid': (p) => writeRecord('mark-paid', p),
  'lead-status': (p) => writeRecord('lead-status', p),
  // The Money Agent (lib/money-rules.ts).
  'add-subscription': (p) => writeRecord('add-subscription', p),   // 🟡 rule 6
  'renewal-reminder': (p) => writeRecord('renewal-reminder', p),   // 🟢 rule 3
  'tag-expense': (p) => patchMeta('tag-expense', p),               // 🟢 rule 2
  'mark-claimed': (p) => patchMeta('mark-claimed', p),             // 🟡 rule 7
  // The Latex Usage agent (lib/latex-rules.ts).
  'latex-log': (p) => latexLog('latex-log', p),         // 🟢 rule 1 · 🟡 rule 5 when odd
  'latex-edit': (p) => latexEdit('latex-edit', p),      // 🟡 rule 6 (🟢 for today's own entry)
  'latex-report': (p) => latexReport('latex-report', p), // 🟢 rule 1 · 🟡 rule 7 when it disagrees
  // The gallery agents — all DRAFT-only (a human sends).
  'overdue-invoice': (p) => draftOnly('overdue-invoice', p),
  'cold-lead': (p) => draftOnly('cold-lead', p),
  'content-approval': (p) => draftOnly('content-approval', p),
  'leave-claim': (p) => draftOnly('leave-claim', p),
  'renewal-nudge': (p) => draftOnly('renewal-nudge', p),
  'viewing-followup': (p) => draftOnly('viewing-followup', p),
}

// ============================================================
// SCHEDULED CHECKS — the 'daily' agents the merged cron (/api/cron-daily) sweeps.
//
// 🔒 Don't edit the SHAPE. A scheduled agent's check() reads today's rows and
// returns a list of proposals to CREATE — it NEVER executes anything itself
// (scheduled agents still pass through the 🟡 ASK zone; the human decides). The
// cron calls propose() for each, so a stable idempotency_key (keyed by row + day)
// means re-running the cron never duplicates a proposal.
//
// 👉 To make YOUR daily agent run in the cron: add ONE entry here whose `key`
//    matches an EXECUTORS key above. Everything else (create → surface → approve →
//    execute-once → audit) is already wired.
// ============================================================
import type { Rec } from '@/lib/records'
import { rm } from '@/lib/records'
import { recurringCharges, niceDate } from '@/lib/morning-report'
import { RENEWAL_WARN_DAYS } from '@/lib/money-rules'

// `auto: true` = this one is 🟢 graduated (autopilot: run it, then just tell me).
// Omitted/false = 🟡 ask first (the safe default every agent starts on).
export type ProposalDraft = { idempotencyKey: string; payload: any; text: string; auto?: boolean }
export type ScheduledCheck = {
  key: string
  label: string
  check: (rows: Rec[], today: string) => ProposalDraft[]
}

// Whole days between a due date and today (positive = overdue).
function daysPast(due: string | null, today: string): number {
  if (!due) return 0
  return Math.floor((Date.parse(today) - Date.parse(due)) / 86_400_000)
}

// Finance · Overdue-Invoice Chaser (the worked example): unpaid cash_in more than
// 7 days past due → draft a chase for the owner to send. DRAFT only — never sends.
const overdueInvoiceCheck: ScheduledCheck = {
  key: 'overdue-invoice',
  label: 'Overdue-Invoice Chaser',
  check: (rows, today) =>
    rows
      .filter(
        (r) =>
          r.category === 'cash_in' &&
          (r.status || '').toLowerCase() !== 'paid' &&
          r.due_date &&
          daysPast(r.due_date, today) > 7,
      )
      .map((r) => {
        const late = daysPast(r.due_date, today)
        const who = (r.meta?.customer as string) || r.title
        return {
          idempotencyKey: `overdue-invoice:${r.id}:${today}`,
          payload: {
            row_id: r.id,
            channel: 'whatsapp',
            text:
              `Hi ${who}, a friendly reminder that ${rm(r.amount)} for "${r.title}" is now ` +
              `${late} days past due. Could you let me know when it'll be settled? Thank you!`,
          },
          text: `💸 Overdue: <b>${r.title}</b> (${rm(r.amount)}, ${late}d late). Draft a chase for you to send?`,
        }
      }),
}

// ---- The Money Agent's daily checks (lib/money-rules.ts) -------------------
// Your subscription list = records with category 'subscription' (status active).
const subscriptions = (rows: Rec[]) =>
  rows.filter(r => r.category === 'subscription' && (r.status || '') === 'active' && Number(r.amount) > 0)
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// 🟡 Rule 6: a charge that repeats monthly but isn't on your list → ask to add it.
// The idempotency key is per merchant, so a NO is remembered and never re-asked.
const newSubscriptionCheck: ScheduledCheck = {
  key: 'add-subscription',
  label: 'Subscription Spotter',
  check: (rows, today) => {
    const listed = subscriptions(rows).map(r => String(r.meta?.merchant || r.title))
    return recurringCharges(rows, today)
      .filter(c => !listed.some(n => same(n, c.name)))
      .map(c => ({
        idempotencyKey: `add-subscription:${c.name.toLowerCase()}`,
        payload: {
          op: 'insert', category: 'subscription', title: c.name, amount: c.amount, status: 'active',
          meta: { merchant: c.name, cadence: 'monthly', last_paid: c.lastPaid },
        },
        text:
          `🔁 Looks like a subscription: <b>${c.name}</b> ~${rm(c.amount)}/month (paid in ${c.months} months, next around ${niceDate(c.date)}).\n` +
          `Add it to your subscription list, so I warn you ${RENEWAL_WARN_DAYS} days before it renews?`,
      }))
  },
}

// 🟢 Rule 3: a listed subscription renews within 3 days → add a reminder task, tell you.
const renewalReminderCheck: ScheduledCheck = {
  key: 'renewal-reminder',
  label: 'Renewal Reminder',
  check: (rows, today) => {
    const charges = recurringCharges(rows, today)
    return subscriptions(rows).flatMap(sub => {
      const name = String(sub.meta?.merchant || sub.title)
      const c = charges.find(x => same(x.name, name))
      if (!c || c.days > RENEWAL_WARN_DAYS) return []
      const key = `renewal-reminder:${name.toLowerCase()}:${c.date}`
      return [{
        idempotencyKey: key,
        auto: true,
        payload: {
          op: 'insert', category: 'task', status: 'open', due_date: c.date,
          title: `Renewal: ${name} ~${rm(c.amount)} on ${niceDate(c.date)}. Keep or cancel?`,
          meta: { renewal_of: name },
          idempotencyKey: key,
        },
        text: `🔔 <b>${name}</b> renews ${c.days === 0 ? 'today' : c.days === 1 ? 'tomorrow' : `in ${c.days} days`} (~${rm(c.amount)}, ${niceDate(c.date)}). I added a reminder to your Tasks. Not using it? Cancel it yourself before then; I can't cancel things for you.`,
      }]
    })
  },
}

export const SCHEDULED: ScheduledCheck[] = [overdueInvoiceCheck, newSubscriptionCheck, renewalReminderCheck]
