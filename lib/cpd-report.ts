import 'server-only'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import type { CpdDay } from './latex'

// Reads the "CPD SV REPORT P6 <MONTH>.xlsx" daily report (zipped or not).
// One sheet per day, named DD.MM.YYYY. Section 5 "INVENTORY SUMMARY", rows 60–63:
//   D = latex type · F = containers not pumped (kg) · K = bulk tank today (kg)
//   P = MIXING BLEND (TURUN) kg  ← the latex used that day
// The file is DATA: we only read numbers from fixed cells, nothing else.

const num = (v: unknown) => {
  const x = v && typeof v === 'object' && !(v instanceof Date) ? ((v as any).result ?? (v as any).text ?? null) : v
  const n = typeof x === 'number' ? x : parseFloat(String(x ?? '').replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}
const txt = (v: unknown) => {
  const x = v && typeof v === 'object' && !(v instanceof Date)
    ? ((v as any).result ?? (v as any).text ?? ((v as any).richText ? (v as any).richText.map((t: any) => t.text).join('') : '')) : v
  return String(x ?? '').trim()
}

export async function xlsxFromAttachment(buf: Buffer, filename: string): Promise<Buffer | null> {
  if (!/\.zip$/i.test(filename)) return /\.xlsx$/i.test(filename) ? buf : null
  const zip = await JSZip.loadAsync(buf)
  const f = Object.values(zip.files).find(z => !z.dir && /\.xlsx$/i.test(z.name))
  return f ? Buffer.from(await f.async('uint8array')) : null
}

export async function parseCpdReport(xlsx: Buffer): Promise<CpdDay[]> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(xlsx as any)
  const days: CpdDay[] = []
  for (const ws of wb.worksheets) {
    const m = ws.name.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
    if (!m) continue
    const date = `${m[3]}-${m[2]}-${m[1]}`
    const byType: Record<string, number> = {}, stockByType: Record<string, number> = {}
    for (let r = 60; r <= 63; r++) {
      const type = txt(ws.getCell(`D${r}`).value).replace(/\s+/g, ' ')
      if (!type) continue
      byType[type] = Math.round(num(ws.getCell(`P${r}`).value) * 10) / 10
      stockByType[type] = Math.round((num(ws.getCell(`K${r}`).value) + num(ws.getCell(`F${r}`).value)) * 10) / 10
    }
    if (!Object.keys(byType).length) continue
    const shift = txt(ws.getCell('D7').value) || txt(ws.getCell('E7').value) || null
    days.push({ date, shift, byType, stockByType })
  }
  return days.sort((a, b) => a.date.localeCompare(b.date))
}
