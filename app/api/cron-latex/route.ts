import { sendMessage } from '@/lib/telegram'
import { composio } from '@/lib/gmail-import'
import { parseCpdReport, xlsxFromAttachment } from '@/lib/cpd-report'
import { importCpdDays, latexEveningText } from '@/lib/latex'

// 🧪 The Latex Usage agent's 6pm job (Vercel cron, 10:00 UTC = 6pm Malaysia).
//   ① If Composio is connected: read the newest "Daily report" email with a CPD SV
//      REPORT attachment and file any new days (rule 1 🟢 / rule 7 🟡 if it
//      disagrees with the form).
//   ② Send the evening summary + "form not filled" reminder (rules 3 + 4).
// Same FAIL-CLOSED Bearer as the morning cron. ?preview=1 returns the text only.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const QUERY = 'newer_than:3d has:attachment (subject:"daily report" OR filename:"CPD SV REPORT")'

async function importNewestReport(owner?: string) {
  const data = await composio('GMAIL_FETCH_EMAILS', { query: QUERY, max_results: 3, verbose: true, include_payload: false })
  const msgs: any[] = Array.isArray(data.messages) ? data.messages : []
  for (const msg of msgs) {
    const att = (msg.attachmentList ?? []).find((a: any) => /CPD.*REPORT.*\.(zip|xlsx)$/i.test(a.filename ?? ''))
    if (!att) continue
    const got = await composio('GMAIL_GET_ATTACHMENT', { message_id: msg.messageId, attachment_id: att.attachmentId, file_name: att.filename })
    const url = got?.file?.s3url
    if (!url) continue
    const buf = Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(20000) })).arrayBuffer())
    const xlsx = await xlsxFromAttachment(buf, att.filename)
    if (!xlsx) continue
    const days = await parseCpdReport(xlsx)
    return { email: String(msg.messageId), ...(await importCpdDays(days, String(msg.messageId), owner)) }
  }
  return null
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('forbidden', { status: 401 })
  const preview = new URL(req.url).searchParams.get('preview') === '1'
  const owner = process.env.OWNER_CHAT_ID?.trim()

  let note = ''
  if (!preview && process.env.COMPOSIO_API_KEY?.trim()) {
    try {
      const r = await importNewestReport(owner)
      if (r && (r.filed.length || r.asked.length)) {
        note = `\n\n📊 CPD report from Gmail: ${r.filed.length ? `filed ${r.filed.join(', ')}` : ''}${r.asked.length ? ` · 🟡 ${r.asked.length} day(s) differ from the form, tap ✅ above` : ''}`
      }
    } catch (e) { console.error('[CFO] cpd import failed:', e); note = '\n\n⚠️ Couldn\'t read today\'s CPD report from Gmail.' }
  }

  const text = (await latexEveningText()) + note
  if (preview) return new Response(text.replace(/<[^>]+>/g, ''), { headers: { 'content-type': 'text/plain; charset=utf-8' } })
  if (owner) await sendMessage(owner, text)
  return Response.json({ ok: true, sent: !!owner })
}
