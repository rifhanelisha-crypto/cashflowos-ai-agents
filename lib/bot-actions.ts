import 'server-only'
import { randomUUID } from 'crypto'
import type { Rec } from './records'
import { rm } from './records'
import { runAutopilot, proposeAndNotify } from './actions'
import { sendWithButtons } from './telegram'
import { guessScope, scopeKeyboard, SCOPE_LABEL, type Scope } from './money-rules'
import { logLatexUsage, editLatexEntry, latexEveningText } from './latex'

// 🔒 Don't edit — this keeps your robot safe.
// The Jarvis bot's WRITE hands (V2). Where lib/bot-tools.ts only READS, these
// tools ACT — but every one of them goes through the SAME approval engine the
// photo pipeline uses (lib/actions.ts), so the autonomy dial applies exactly:
//   🟢 small + reversible (add a task/lead, a small expense) → autopilot: it runs
//      once, then tells you, with a /undo escape hatch.
//   🟡 money / pipeline truth (log income, mark an invoice paid, move a lead,
//      a big expense) → propose: Approve/Reject buttons go to Telegram; nothing
//      happens until you tap ✅.
//   🔴 message a customer / move money / delete → NOT a tool. It does not exist.
// Nothing here writes a row directly — it all funnels through runAutopilot /
// proposeAndNotify, which is the only once-only execution path.

// The tool schemas handed to Claude alongside the read tools. Claude picks one
// when the owner asks to add/log/mark/update something.
export const BOT_ACTION_TOOLS = [
  {
    name: 'log_expense',
    description:
      'Record a business expense (cash out) from what the owner typed (no photo). At or under the ' +
      'auto-file threshold it files itself (🟢, undoable); over it, it asks the owner to approve (🟡). ' +
      'Use for "log RM45 Grab", "I spent 1200 on Facebook ads".',
    input_schema: {
      type: 'object' as const,
      properties: {
        merchant: { type: 'string', description: 'Who it was paid to (Grab, Adobe, Maybank…).' },
        amount: { type: 'number', description: 'Amount in RM.' },
        category: { type: 'string', description: 'Optional label (Meals, Software, Ads…).' },
      },
      required: ['merchant', 'amount'],
    },
  },
  {
    name: 'add_task',
    description:
      'Add an open task/to-do. Reversible, so it just does it (🟢) and gives an /undo. ' +
      'Use for "add task: chase supplier Friday", "remind me to call the printer".',
    input_schema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string', description: 'What the task is.' },
        due_date: { type: 'string', description: 'Optional YYYY-MM-DD deadline.' },
        owner: { type: 'string', description: 'Optional person responsible.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_lead',
    description:
      'Add a new lead to the pipeline. Reversible, so it just does it (🟢) with an /undo. ' +
      'Use for "add lead Angela, RM8000, ig", "new lead: Koperasi ABC".',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Lead / person / company name.' },
        value: { type: 'number', description: 'Optional deal value in RM.' },
        stage: {
          type: 'string',
          enum: ['new', 'contacted', 'appointment', 'closed', 'nurture'],
          description: 'Optional starting stage. Default new.',
        },
        source: { type: 'string', description: 'Optional where it came from (ig, referral, ad).' },
      },
      required: ['name'],
    },
  },
  {
    name: 'log_cash_in',
    description:
      'Record money coming IN / an invoice raised. Because it changes the money picture it always ' +
      'asks first (🟡 Approve). Use for "log RM5000 from Koochester", "invoice ABC 3200".',
    input_schema: {
      type: 'object' as const,
      properties: {
        source: { type: 'string', description: 'Who it is from / what it is for.' },
        amount: { type: 'number', description: 'Amount in RM.' },
        customer: { type: 'string', description: 'Optional customer name.' },
      },
      required: ['source', 'amount'],
    },
  },
  {
    name: 'mark_invoice_paid',
    description:
      'Mark an existing unpaid invoice (cash_in) as PAID. Money truth → asks first (🟡 Approve). ' +
      'Give the customer name or invoice title; if it is unclear which one, I will list the matches. ' +
      'Use for "mark Angela\'s invoice paid", "the ABC invoice is settled".',
    input_schema: {
      type: 'object' as const,
      properties: {
        invoice: { type: 'string', description: 'Customer name or invoice title to match.' },
      },
      required: ['invoice'],
    },
  },
  {
    name: 'update_lead_status',
    description:
      'Move a lead to a new pipeline stage. Pipeline truth → asks first (🟡 Approve). ' +
      'Use for "move Angela to appointment", "mark Koochester closed".',
    input_schema: {
      type: 'object' as const,
      properties: {
        lead: { type: 'string', description: 'Lead / customer name to match.' },
        stage: {
          type: 'string',
          enum: ['new', 'contacted', 'appointment', 'closed', 'nurture'],
          description: 'The stage to move them to.',
        },
      },
      required: ['lead', 'stage'],
    },
  },
]

// The Money Agent's two chat tools (lib/money-rules.ts, rules 2 and 7).
BOT_ACTION_TOOLS.push(
  {
    name: 'tag_expense',
    description:
      'Tag an existing Cash Out expense as personal or Hartalega work, and optionally fix its category. ' +
      'Small and reversible, so it just does it (🟢). Use for "the KLIA Ekspres one is work", ' +
      '"tag the spa as personal".',
    input_schema: {
      type: 'object' as const,
      properties: {
        expense: { type: 'string', description: 'Merchant or title words to find the expense.' },
        scope: { type: 'string', enum: ['personal', 'work'], description: 'Personal or Hartalega work.' },
        category: { type: 'string', description: 'Optional new category (Meals, Transport, Software…).' },
      },
      required: ['expense', 'scope'],
    },
  } as any,
  {
    name: 'mark_claimed',
    description:
      'Mark Hartalega WORK receipts as claimed (submitted to Hartalega) or reimbursed (money received). ' +
      'Changes money records, so it only PROPOSES (🟡 Approve buttons). Give a merchant to pick one, ' +
      'or "all" for every work receipt not yet at that status. Use for "mark my work receipts claimed", ' +
      '"KLIA Ekspres was reimbursed".',
    input_schema: {
      type: 'object' as const,
      properties: {
        which: { type: 'string', description: 'Merchant/title words, or "all".' },
        status: { type: 'string', enum: ['claimed', 'reimbursed'] },
      },
      required: ['which', 'status'],
    },
  } as any,

  {
    name: 'log_latex_usage',
    description:
      'Latex Usage agent (Hartalega P6-CPD): save the TOTAL kg of latex used on a day. 🟢 saves straight away ' +
      '(offers /undo); 🟡 if the day goes over 2× the 14-day average it sends Approve buttons instead. ' +
      'Use for "used 48,000 kg latex today shift A line 64". Never guess the kg; ask if it is missing.',
    input_schema: {
      type: 'object' as const,
      properties: {
        kg: { type: 'number', description: 'Total kg of latex used.' },
        date: { type: 'string', description: 'YYYY-MM-DD (Malaysia date). Omit for today.' },
        shift: { type: 'string', enum: ['A', 'B'] },
        line: { type: 'string', description: 'Production line / machine, e.g. 64.' },
        remarks: { type: 'string' },
      },
      required: ['kg'],
    },
  } as any,
  {
    name: 'change_latex_usage',
    description:
      'Change the kg of an existing latex form entry. Today\'s entry changes straight away (🟢); a past day ' +
      'needs the owner\'s ✅ (🟡 buttons). Use for "change 12 Dec latex to 50,000 kg". Cannot delete.',
    input_schema: {
      type: 'object' as const,
      properties: {
        date: { type: 'string', description: 'YYYY-MM-DD of the entry.' },
        kg: { type: 'number', description: 'The corrected total kg.' },
      },
      required: ['date', 'kg'],
    },
  } as any,
  {
    name: 'latex_summary',
    description: 'Read-only: latex used today vs the 14-day average, stock left and days of cover. Use for "how much latex today?", "latex stock?".',
    input_schema: { type: 'object' as const, properties: {} },
  } as any,
)

export const ACTION_TOOL_NAMES = new Set(BOT_ACTION_TOOLS.map(t => t.name))

export type BotActionCtx = { chatId: number; thresholdRM: number; rows: Rec[] }

// Find at most a few candidate rows by fuzzy name/title match within a category.
function matchRows(rows: Rec[], category: string, q: string, unpaidOnly = false): Rec[] {
  const needle = q.toLowerCase().trim()
  return rows.filter(r => {
    if (r.category !== category) return false
    if (unpaidOnly && ['paid', 'done', 'closed', 'reversed'].includes((r.status || '').toLowerCase())) return false
    const hay = `${r.title} ${r.meta?.customer || ''} ${r.meta?.company || ''}`.toLowerCase()
    return needle ? hay.includes(needle) : false
  })
}

// ------------------------------------------------------------
// runBotAction — execute ONE action tool. Returns a compact JSON string the loop
// feeds back to Claude (so Claude can phrase the final reply, including any /undo
// id or "tap Approve above"). Every write goes through the CAS engine; a duplicate
// or lost race degrades to a calm status. Never throws.
// ------------------------------------------------------------
export async function runBotAction(name: string, input: any, ctx: BotActionCtx): Promise<string> {
  const { chatId, thresholdRM, rows } = ctx
  try {
    // ---- 🟢/🟡 log_expense — mirrors the photo pipeline's dial, text-first. ----
    if (name === 'log_expense') {
      const amount = Number(input?.amount)
      const merchant = String(input?.merchant || '').trim()
      if (!Number.isFinite(amount) || amount <= 0) return JSON.stringify({ status: 'error', message: 'I need a positive amount to log.' })
      const payload = {
        kind: 'receipt', amount, merchant,
        category: input?.category || undefined,
        note: 'Logged via Jarvis (typed, no photo)',
        idempotencyKey: randomUUID(),
      }
      const scope = guessScope(merchant, input?.category)
      if (amount <= thresholdRM) {
        const done = await runAutopilot('expense', { ...payload, scope: scope || undefined, auto: true })
        if (!done) return JSON.stringify({ status: 'noop', message: 'That looked already handled — nothing double-filed.' })
        if (!scope && done.result.record_id) await askScope(chatId, done.result.record_id, merchant, amount)
        return JSON.stringify({
          status: 'filed', zone: 'green', record_id: done.row.id,
          tag: scope ? SCOPE_LABEL[scope] : 'not sure — Personal/Work buttons sent',
          filed: `${rm(done.result.amount)} · ${done.result.category || 'expense'}${merchant ? ' · ' + merchant : ''}`,
          undo: `/undo-${done.row.id}`,
          tell_user: 'Filed automatically because it is at/under the auto-file limit. Offer the /undo id.',
        })
      }
      const row = await proposeAndNotify({
        agentKey: 'expense', idempotencyKey: payload.idempotencyKey, payload, chatId,
        text: `🧾 Log expense <b>${rm(amount)}</b>${merchant ? ` · ${merchant}` : ''}? That is over your RM${thresholdRM} auto-file limit.`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, tell_user: `Proposed a ${rm(amount)} expense — Approve/Reject buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already waiting on your YES for this one.' },
      )
    }

    // ---- 🟢 add_task — reversible → autopilot. ----
    if (name === 'add_task') {
      const title = String(input?.title || '').trim()
      if (!title) return JSON.stringify({ status: 'error', message: 'What is the task?' })
      const done = await runAutopilot('add-task', {
        op: 'insert', category: 'task', title, status: 'open',
        due_date: input?.due_date || null,
        meta: { owner: input?.owner || undefined },
        idempotencyKey: randomUUID(),
      })
      if (!done) return JSON.stringify({ status: 'noop', message: 'Already added.' })
      return JSON.stringify({
        status: 'added', zone: 'green', record_id: done.row.id, task: title,
        due_date: input?.due_date || null, undo: `/undo-${done.row.id}`,
        tell_user: 'Added it (autopilot, reversible). Offer the /undo id.',
      })
    }

    // ---- 🟢 add_lead — reversible → autopilot. ----
    if (name === 'add_lead') {
      const nm = String(input?.name || '').trim()
      if (!nm) return JSON.stringify({ status: 'error', message: 'What is the lead name?' })
      const value = Number(input?.value)
      const done = await runAutopilot('add-lead', {
        op: 'insert', category: 'lead', title: nm,
        amount: Number.isFinite(value) ? value : 0,
        status: input?.stage || 'new',
        meta: { customer: nm, source: input?.source || undefined },
        idempotencyKey: randomUUID(),
      })
      if (!done) return JSON.stringify({ status: 'noop', message: 'Already added.' })
      return JSON.stringify({
        status: 'added', zone: 'green', record_id: done.row.id, lead: nm,
        value: Number.isFinite(value) ? rm(value) : null, stage: input?.stage || 'new',
        undo: `/undo-${done.row.id}`, tell_user: 'Added the lead (autopilot). Offer the /undo id.',
      })
    }

    // ---- 🟡 log_cash_in — money → ask first. ----
    if (name === 'log_cash_in') {
      const amount = Number(input?.amount)
      const source = String(input?.source || '').trim()
      if (!Number.isFinite(amount) || amount <= 0) return JSON.stringify({ status: 'error', message: 'I need a positive amount.' })
      const row = await proposeAndNotify({
        agentKey: 'log-cash-in',
        idempotencyKey: randomUUID(),
        payload: { op: 'insert', category: 'cash_in', title: source || 'Income', amount, status: 'pending', meta: { customer: input?.customer || undefined } },
        chatId,
        text: `💰 Log income <b>${rm(amount)}</b>${source ? ` from ${source}` : ''}? (Approve to add to Cash In.)`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, tell_user: `Proposed ${rm(amount)} income — buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already proposed.' },
      )
    }

    // ---- 🟡 mark_invoice_paid — resolve, then ask first. ----
    if (name === 'mark_invoice_paid') {
      const matches = matchRows(rows, 'cash_in', String(input?.invoice || ''), true)
      if (matches.length === 0) return JSON.stringify({ status: 'not_found', message: `No unpaid invoice matching "${input?.invoice}".` })
      if (matches.length > 1) {
        return JSON.stringify({ status: 'ambiguous', message: 'Which one?', candidates: matches.slice(0, 5).map(r => ({ id: r.id, title: r.title, who: r.meta?.customer || null, amount: rm(r.amount) })) })
      }
      const inv = matches[0]
      const row = await proposeAndNotify({
        agentKey: 'mark-paid',
        idempotencyKey: randomUUID(),
        payload: { op: 'update', record_id: inv.id, status: 'paid' },
        chatId,
        text: `💰 Mark <b>${inv.title}</b> (${rm(inv.amount)}) as <b>PAID</b>? (Approve to confirm.)`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, record_id: inv.id, tell_user: `Proposed marking "${inv.title}" paid — buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already proposed.' },
      )
    }

    // ---- 🟡 update_lead_status — resolve, then ask first. ----
    if (name === 'update_lead_status') {
      const stage = String(input?.stage || '').toLowerCase()
      const valid = ['new', 'contacted', 'appointment', 'closed', 'nurture']
      if (!valid.includes(stage)) return JSON.stringify({ status: 'error', message: `Stage must be one of ${valid.join(', ')}.` })
      const matches = matchRows(rows, 'lead', String(input?.lead || ''))
      if (matches.length === 0) return JSON.stringify({ status: 'not_found', message: `No lead matching "${input?.lead}".` })
      if (matches.length > 1) {
        return JSON.stringify({ status: 'ambiguous', message: 'Which lead?', candidates: matches.slice(0, 5).map(r => ({ id: r.id, name: r.meta?.customer || r.title, stage: r.status })) })
      }
      const lead = matches[0]
      const row = await proposeAndNotify({
        agentKey: 'lead-status',
        idempotencyKey: randomUUID(),
        payload: { op: 'update', record_id: lead.id, status: stage },
        chatId,
        text: `🎯 Move <b>${lead.meta?.customer || lead.title}</b> to <b>${stage}</b>? (Approve to update the pipeline.)`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, record_id: lead.id, tell_user: `Proposed moving "${lead.meta?.customer || lead.title}" to ${stage} — buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already proposed.' },
      )
    }

    // ---- 🟢 tag_expense — rule 2: tag Personal/Work (+ category). ----
    if (name === 'tag_expense') {
      const scope = input?.scope === 'work' ? 'work' : input?.scope === 'personal' ? 'personal' : null
      if (!scope) return JSON.stringify({ status: 'error', message: 'Personal or work?' })
      const matches = matchRows(rows, 'cash_out', String(input?.expense || ''))
      if (matches.length === 0) return JSON.stringify({ status: 'not_found', message: `No expense matching "${input?.expense}".` })
      if (matches.length > 3) {
        return JSON.stringify({ status: 'ambiguous', message: 'Which one?', candidates: matches.slice(0, 5).map(r => ({ id: r.id, title: r.title, date: r.due_date, amount: rm(r.amount) })) })
      }
      const patch: Record<string, any> = { scope }
      if (input?.category) patch.category = String(input.category)
      const done = await runAutopilot('tag-expense', { record_ids: matches.map(r => r.id), meta_patch: patch, idempotencyKey: randomUUID() })
      if (!done) return JSON.stringify({ status: 'error', message: 'Could not tag it — try again.' })
      return JSON.stringify({
        status: 'tagged', zone: 'green', tagged: matches.map(r => r.title), as: SCOPE_LABEL[scope],
        tell_user: 'Tagged (autopilot). To change it, they can just tell you again — no /undo needed.',
      })
    }

    // ---- 🟡 mark_claimed — rule 7: claim status on WORK receipts, ask first. ----
    if (name === 'mark_claimed') {
      const status = input?.status === 'reimbursed' ? 'reimbursed' : 'claimed'
      const which = String(input?.which || '').trim()
      const work = rows.filter(r => r.category === 'cash_out' && r.meta?.scope === 'work' && r.meta?.claim_status !== status)
      const picked = /^all$/i.test(which) ? work : work.filter(r => `${r.title} ${r.meta?.merchant || ''}`.toLowerCase().includes(which.toLowerCase()))
      if (picked.length === 0) {
        return JSON.stringify({ status: 'not_found', message: `No work receipts${/^all$/i.test(which) ? '' : ` matching "${which}"`} waiting to be marked ${status}. Only receipts tagged 💼 Work count — tag one first with tag_expense.` })
      }
      const totalRM = picked.reduce((s, r) => s + Number(r.amount || 0), 0)
      const list = picked.slice(0, 8).map(r => `• ${r.title} ${rm(r.amount)}`).join('\n') + (picked.length > 8 ? `\n…and ${picked.length - 8} more` : '')
      const row = await proposeAndNotify({
        agentKey: 'mark-claimed',
        idempotencyKey: randomUUID(),
        payload: { record_ids: picked.map(r => r.id), meta_patch: { claim_status: status }, amount: totalRM, merchant: `${picked.length} work receipt${picked.length > 1 ? 's' : ''} → ${status}` },
        chatId,
        text: `💼 Mark <b>${picked.length}</b> work receipt${picked.length > 1 ? 's' : ''} (<b>${rm(totalRM)}</b>) as <b>${status}</b>?\n${list}`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, tell_user: `Proposed marking ${picked.length} work receipts ${status} — tell them to tap ✅ above.` }
          : { status: 'noop', message: 'Already proposed.' },
      )
    }

    // ---- 🧪 Latex Usage agent (lib/latex-rules.ts) ----
    if (name === 'log_latex_usage') {
      const out = await logLatexUsage({ kg: Number(input?.kg), date: input?.date, shift: input?.shift, line: input?.line, remarks: input?.remarks, enteredBy: 'Owner (Telegram)', source: 'telegram' })
      return JSON.stringify(out.ok
        ? { status: out.zone === 'yellow' ? 'proposed' : 'done', zone: out.zone, tell_user: out.message + (out.zone === 'green' && out.actionId ? ` Undo: /undo-${out.actionId}` : out.zone === 'yellow' ? ' Tap ✅ above.' : '') }
        : { status: 'error', message: out.message })
    }
    if (name === 'change_latex_usage') {
      const out = await editLatexEntry({ date: String(input?.date || ''), kg: Number(input?.kg), by: 'Owner (Telegram)', chatId: String(chatId) })
      return JSON.stringify(out.ok ? { status: out.zone === 'yellow' ? 'proposed' : 'done', tell_user: out.message } : { status: 'error', message: out.message })
    }
    if (name === 'latex_summary') {
      return JSON.stringify({ status: 'ok', summary_html: await latexEveningText() })
    }

    return JSON.stringify({ status: 'error', message: `unknown action "${name}"` })
  } catch (e: any) {
    console.error('[CFO] bot action failed:', e)
    return JSON.stringify({ status: 'error', message: 'that action failed — try again or do it in the app' })
  }
}

// Rule 2: when the robot can't tell Personal from Work, it asks with 2 buttons.
export async function askScope(chatId: number | string, recordId: number, merchant: string, amount: number): Promise<void> {
  await sendWithButtons(
    chatId,
    `🤔 Is <b>${merchant || 'this'}</b> (${rm(amount)}) personal or Hartalega work?`,
    scopeKeyboard(recordId),
  )
}
export type { Scope }
