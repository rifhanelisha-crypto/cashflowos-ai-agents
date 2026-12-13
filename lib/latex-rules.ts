// 👉 YOUR LATEX USAGE AGENT'S RULES — the one place they're written down.
// The Latex tab, the AI Employees tab and the bot's /latex-rules command all read
// this file, and the code in lib/latex.ts follows it.
//
// Framework: When → Look at → Propose → Ask before.
// Zones:     🟢 Autopilot (small, reversible: do it, then tell me)
//            🟡 Ask-first (real consequences: propose, wait for my YES)
//            🔴 Never     (deleting, ordering, messaging anyone alone)
import type { Zone } from './money-rules'

export const ODD_FACTOR = 2          // a day over 2× the recent daily average waits for your ✅
export const AVERAGE_DAYS = 14       // "recent" = the last 14 days that have usage
export const EVENING_PING_MYT = '6pm'
export const LATEX_TYPES = ['KNL 834', 'NANTEX 6729', 'NANTEX 6730', 'LG125 / LG PETRONAS'] as const

export const LATEX_FRAMEWORK = {
  when: [
    'The CPD daily report arrives in Gmail ("Daily report")',
    'You or staff fill the daily usage form (app or Telegram)',
    `Every evening at ${EVENING_PING_MYT}`,
  ],
  lookAt: [
    '"MIXING BLEND (TURUN)" kg = latex used, per type',
    'Bulk tank today + containers not pumped = stock left',
    `Your ${AVERAGE_DAYS}-day average usage`,
  ],
  propose: [
    'Save the day\'s usage and update stock left',
    'Send the evening summary: used today, vs average, stock, days of cover',
    'Remind you if nothing was entered today',
  ],
  askBefore: [
    `Saving a day over ${ODD_FACTOR}× the average`,
    'Changing an entry from a past day',
    'Replacing form figures with a report that disagrees',
  ],
}

export const LATEX_RULES: { n: number; zone: Zone; action: string }[] = [
  { n: 1, zone: 'green', action: 'Save a usage entry or today\'s report (offers /undo)' },
  { n: 2, zone: 'green', action: 'Update stock left and days of cover' },
  { n: 3, zone: 'green', action: `Send the ${EVENING_PING_MYT} usage summary on Telegram` },
  { n: 4, zone: 'green', action: 'Remind you when today\'s form isn\'t filled' },
  { n: 5, zone: 'yellow', action: `Save an entry that makes the day over ${ODD_FACTOR}× the daily average` },
  { n: 6, zone: 'yellow', action: 'Change an entry from a past day' },
  { n: 7, zone: 'yellow', action: 'Replace form figures with a new report that disagrees' },
  { n: 8, zone: 'red', action: 'Delete usage records' },
  { n: 9, zone: 'red', action: 'Order latex or contact suppliers' },
  { n: 10, zone: 'red', action: 'Send reports to anyone else (Hartalega, suppliers)' },
]

export function latexRulesTelegram(): string {
  const ZL: Record<Zone, string> = { green: '🟢 Autopilot', yellow: '🟡 Ask-first', red: '🔴 Never' }
  const zone = (z: Zone, blurb: string) =>
    `<b>${ZL[z]}</b> — ${blurb}\n` + LATEX_RULES.filter(r => r.zone === z).map(r => `${r.n}. ${r.action}`).join('\n')
  return (
    `🧪 <b>Latex Usage rules</b>\n\n` +
    `<b>1. When</b> ${LATEX_FRAMEWORK.when.join(' · ')}\n` +
    `<b>2. Look at</b> ${LATEX_FRAMEWORK.lookAt.join(' · ')}\n` +
    `<b>3. Propose</b> ${LATEX_FRAMEWORK.propose.join(' · ')}\n` +
    `<b>4. Ask before</b> ${LATEX_FRAMEWORK.askBefore.join(' · ')}\n\n` +
    zone('green', 'I just do it, then tell you') + '\n\n' +
    zone('yellow', 'I propose, you tap ✅') + '\n\n' +
    zone('red', 'I can\'t do these, ever') + '\n\n' +
    `Log usage: "used 48,000 kg latex today shift A line 64". Fix one: "change 12 Dec latex to 50,000 kg".`
  )
}
