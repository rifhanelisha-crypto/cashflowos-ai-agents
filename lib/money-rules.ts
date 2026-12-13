// 👉 YOUR MONEY AGENT'S RULES — the one place they're written down.
// The app's AI Employees tab and the bot's /rules command both read this file,
// and the code paths below follow it. Change a rule here AND in the code it names.
//
// Framework: When → Look at → Propose → Ask before.
// Zones:     🟢 Autopilot (small, reversible: do it, then tell me)
//            🟡 Ask-first (real consequences: propose, wait for my YES)
//            🔴 Never     (moving money, deleting, messaging anyone alone)

export const AUTO_FILE_LIMIT_RM = 200   // also EXPENSE_APPROVAL_THRESHOLD in Vercel (default 200)
export const RENEWAL_WARN_DAYS = 3

export type Zone = 'green' | 'yellow' | 'red'

export const FRAMEWORK = {
  when: [
    'A receipt photo is sent to the bot',
    'A receipt email arrives in Gmail (checked every morning)',
    `A subscription renews within ${RENEWAL_WARN_DAYS} days`,
    'Every morning at 8am',
  ],
  lookAt: [
    'Cash Out: merchant, amount, date, category',
    'Past receipts, to spot charges that repeat every month',
    'Whether it is personal or a Hartalega work expense',
  ],
  propose: [
    'File the receipt and tag it Personal or Work',
    `Remind you ${RENEWAL_WARN_DAYS} days before a subscription renews`,
    'Add a newly spotted repeat charge to your subscription list',
    'Mark work receipts as claimed / reimbursed',
  ],
  askBefore: [
    `Filing anything over RM${AUTO_FILE_LIMIT_RM}`,
    'Changing your subscription list',
    'Changing the claim status of work receipts',
  ],
}

export const RULES: { n: number; zone: Zone; action: string }[] = [
  { n: 1, zone: 'green', action: `File a receipt up to RM${AUTO_FILE_LIMIT_RM} into Cash Out (offers /undo)` },
  { n: 2, zone: 'green', action: 'Pick its category and tag it Personal or Work (asks with 2 buttons if unsure)' },
  { n: 3, zone: 'green', action: `Add a renewal reminder task ${RENEWAL_WARN_DAYS} days before a subscription renews` },
  { n: 4, zone: 'green', action: 'Ping you on Telegram: renewals and the 8am report' },
  { n: 5, zone: 'yellow', action: `File a receipt over RM${AUTO_FILE_LIMIT_RM}` },
  { n: 6, zone: 'yellow', action: 'Add a newly spotted repeat charge to your subscription list' },
  { n: 7, zone: 'yellow', action: 'Mark work receipts as claimed or reimbursed by Hartalega' },
  { n: 8, zone: 'red', action: 'Pay a bill or move money' },
  { n: 9, zone: 'red', action: 'Cancel a subscription or log in to your accounts' },
  { n: 10, zone: 'red', action: 'Delete records, or email/message anyone (HR, vendors)' },
]

export const ZONE_LABEL: Record<Zone, string> = {
  green: '🟢 Autopilot',
  yellow: '🟡 Ask-first',
  red: '🔴 Never',
}

// The /rules card for Telegram (HTML).
export function rulesTelegram(): string {
  const zone = (z: Zone, blurb: string) =>
    `<b>${ZONE_LABEL[z]}</b> — ${blurb}\n` +
    RULES.filter(r => r.zone === z).map(r => `${r.n}. ${r.action}`).join('\n')
  return (
    `📜 <b>My rules</b>\n\n` +
    `<b>1. When</b> ${FRAMEWORK.when.join(' · ')}\n` +
    `<b>2. Look at</b> ${FRAMEWORK.lookAt.join(' · ')}\n` +
    `<b>3. Propose</b> ${FRAMEWORK.propose.join(' · ')}\n` +
    `<b>4. Ask before</b> ${FRAMEWORK.askBefore.join(' · ')}\n\n` +
    zone('green', 'I just do it, then tell you') + '\n\n' +
    zone('yellow', 'I propose, you tap ✅') + '\n\n' +
    zone('red', 'I can\'t do these, ever') + '\n\n' +
    `Fix a tag: "the KLIA Ekspres one is work". Claims: "mark my work receipts claimed".`
  )
}

// ---- Personal vs Hartalega work ------------------------------------------
// Rule 2: tag the obvious ones, return null when unsure (the bot then asks).
export type Scope = 'personal' | 'work'
const PERSONAL = /foodpanda|grab ?food|nando|mcdonald|kfc|starbucks|zus|tealive|spa\b|salon|sacoor|zalora|shopee|lazada|netflix|spotify|youtube|disney|64personality|oppadak|cinema|gsc|tgv/i
const WORK = /hartalega|chemical|laborator|lab supplies|glove|latex|nitrile|industrial|safety boots|ppe/i

export function guessScope(merchant?: string | null, category?: string | null, extra?: string | null): Scope | null {
  const hay = `${merchant || ''} ${category || ''} ${extra || ''}`
  if (WORK.test(hay)) return 'work'
  if (PERSONAL.test(hay)) return 'personal'
  return null
}

export const SCOPE_LABEL: Record<Scope, string> = { personal: '🏠 Personal', work: '💼 Work' }

// Two buttons under an auto-filed receipt: "which is it?" (callback scp:<id>:p|w).
export function scopeKeyboard(recordId: number) {
  return [[
    { text: '🏠 Personal', callback_data: `scp:${recordId}:p` },
    { text: '💼 Hartalega work', callback_data: `scp:${recordId}:w` },
  ]]
}
