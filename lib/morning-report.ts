import { rm, type Rec } from './records'

// Eli's Morning Report — the sections of the 8am Telegram ping.
// Pure functions over the records list, so they're easy to test and never call
// the network. Dates are Malaysia dates (the cron fires at 08:00 MYT).

const TZ = 'Asia/Kuala_Lumpur'
export const myDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d) // YYYY-MM-DD

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const addMonths = (iso: string, n: number) => {
  const [y, m, day] = iso.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate() // days in target month
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10)
}
const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime()) / 86400000)
const nice = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-MY', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

const out = (rows: Rec[]) => rows.filter(r => r.category === 'cash_out' && r.due_date && Number(r.amount) > 0)
const total = (rows: Rec[]) => rows.reduce((s, r) => s + Number(r.amount || 0), 0)
const merchant = (r: Rec) => String(r.meta?.merchant || r.title.split(' — ')[0] || 'Other')
const kind = (r: Rec) => String(r.meta?.category || 'Other')

// 💸 Yesterday, month-to-date vs the same days last month, top category.
export function spendingPulse(rows: Rec[], today: string): string {
  const spend = out(rows)
  const yesterday = addDays(today, -1)
  const ySpend = spend.filter(r => r.due_date === yesterday)

  const monthStart = today.slice(0, 8) + '01'
  const mtd = spend.filter(r => r.due_date! >= monthStart && r.due_date! <= today)
  const lastStart = addMonths(monthStart, -1)
  const lastSameDay = addMonths(today, -1)
  const lastMtd = spend.filter(r => r.due_date! >= lastStart && r.due_date! <= lastSameDay)

  const lines: string[] = []
  lines.push(
    ySpend.length
      ? `Yesterday: <b>${rm(total(ySpend))}</b> (${ySpend.map(merchant).join(', ')})`
      : 'Yesterday: <b>RM 0</b> 🎉 no spending recorded',
  )

  const m = total(mtd), lm = total(lastMtd)
  let pace = ''
  if (lm > 0) {
    const diff = Math.round(((m - lm) / lm) * 100)
    pace = diff > 10 ? ` · ⚠️ ${diff}% more than this time last month (${rm(lm)})`
      : diff < -10 ? ` · 👍 ${Math.abs(diff)}% less than this time last month (${rm(lm)})`
      : ` · about the same as last month (${rm(lm)})`
  }
  lines.push(`This month so far: <b>${rm(m)}</b>${pace}`)

  if (mtd.length) {
    const byKind = new Map<string, { sum: number; who: Map<string, number> }>()
    for (const r of mtd) {
      const k = byKind.get(kind(r)) ?? { sum: 0, who: new Map() }
      k.sum += Number(r.amount)
      k.who.set(merchant(r), (k.who.get(merchant(r)) ?? 0) + 1)
      byKind.set(kind(r), k)
    }
    const [topKind, top] = [...byKind.entries()].sort((a, b) => b[1].sum - a[1].sum)[0]
    const who = [...top.who.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(', ')
    lines.push(`Top: <b>${topKind} ${rm(top.sum)}</b> (${who})`)
  }
  return `💸 <b>Spending pulse</b>\n${lines.join('\n')}`
}

// 🔔 Recurring bills due in the next 7 days, learnt from receipts: any merchant
// paid in 2+ different months is treated as monthly; next date = last + 1 month.
export type Recurring = { name: string; date: string; amount: number; days: number; months: number; lastPaid: string }
const NOT_A_SUBSCRIPTION = /foodpanda|nando|grab ?food|mcdonald|kfc/i

// Every merchant paid in 2+ different months, with its next expected date.
export function recurringCharges(rows: Rec[], today: string): Recurring[] {
  const byMerchant = new Map<string, Rec[]>()
  for (const r of out(rows)) {
    const k = merchant(r)
    byMerchant.set(k, [...(byMerchant.get(k) ?? []), r])
  }
  const list: Recurring[] = []
  for (const [name, rs] of byMerchant) {
    if (NOT_A_SUBSCRIPTION.test(name)) continue
    const months = new Set(rs.map(r => r.due_date!.slice(0, 7)))
    if (months.size < 2) continue
    // Use the most common amount (ignores one-off top-ups), latest date.
    const sorted = [...rs].sort((a, b) => b.due_date!.localeCompare(a.due_date!))
    const counts = new Map<number, number>()
    for (const r of rs) counts.set(Number(r.amount), (counts.get(Number(r.amount)) ?? 0) + 1)
    const typical = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]
    const lastRegular = sorted.find(r => Math.abs(Number(r.amount) - typical) / typical < 0.15) ?? sorted[0]
    let next = addMonths(lastRegular.due_date!, 1)
    while (next < today) next = addMonths(next, 1)
    list.push({ name, date: next, amount: typical, days: daysBetween(today, next), months: months.size, lastPaid: sorted[0].due_date! })
  }
  return list.sort((a, b) => a.days - b.days)
}

export const niceDate = (iso: string) => nice(iso)

export function billsComing(rows: Rec[], today: string): string {
  const bills = recurringCharges(rows, today).filter(b => b.days <= 7)
  if (!bills.length) return '🔔 <b>Bills coming up</b>\nNothing due in the next 7 days ✓'
  return '🔔 <b>Bills coming up</b>\n' + bills.map(b =>
    `• ${b.days <= 3 ? '⚠️ ' : ''}${b.name} ~<b>${rm(b.amount)}</b> — ${b.days === 0 ? '<b>today</b>' : b.days === 1 ? 'tomorrow' : `in ${b.days} days`} (${nice(b.date)})`,
  ).join('\n')
}

// 🙋 What needs a YES + ✅ tasks due today or overdue.
export function needsYou(rows: Rec[], today: string, proposed: { agent_key: string; payload: any }[]): string {
  const lines: string[] = []
  if (proposed.length) {
    lines.push(`🙋 <b>${proposed.length}</b> waiting on your YES:`)
    for (const a of proposed.slice(0, 5)) {
      const pl = a.payload || {}
      const bit = typeof pl.amount === 'number'
        ? `${rm(pl.amount)}${pl.merchant ? ` · ${pl.merchant}` : ''}`
        : pl.text ? String(pl.text).slice(0, 48) : a.agent_key
      lines.push(`• ${bit}`)
    }
    if (proposed.length > 5) lines.push(`…and ${proposed.length - 5} more`)
  } else {
    lines.push('🙋 Nothing waiting on your YES ✓')
  }

  const DONE = /^(done|closed|complete|completed|cancelled)$/i
  const tasks = rows
    .filter(r => r.category === 'task' && r.due_date && r.due_date <= today && !DONE.test(r.status || ''))
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
  if (tasks.length) {
    lines.push(`✅ <b>${tasks.length}</b> task${tasks.length > 1 ? 's' : ''} due:`)
    for (const t of tasks.slice(0, 6)) {
      const late = daysBetween(t.due_date!, today)
      lines.push(`• ${t.title}${late > 0 ? ` <i>(${late} day${late > 1 ? 's' : ''} late)</i>` : ' <i>(today)</i>'}`)
    }
  } else {
    lines.push('✅ No tasks due today')
  }
  return `📋 <b>Needs you</b>\n${lines.join('\n')}`
}
