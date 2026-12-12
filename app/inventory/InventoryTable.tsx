'use client'
import { useState } from 'react'
import CountUp from '@/app/_components/CountUp'

export type ItemRow = { code: string; name: string; batches: number; physical: number; onOrder: number; available: number }

const qty = (n: number) => n.toLocaleString('en-MY', { maximumFractionDigits: 1 })

// One row per item with a search box (matches code or name).
export default function InventoryTable({ items }: { items: ItemRow[] }) {
  const [q, setQ] = useState('')
  const s = q.trim().toLowerCase()
  const shown = s ? items.filter(i => i.code.toLowerCase().includes(s) || i.name.toLowerCase().includes(s)) : items
  const max = Math.max(1, ...items.map(i => i.physical))
  return (
    <>
      <input className="login-input inv-search" placeholder="Search item code or name…" value={q} onChange={e => setQ(e.target.value)} />
      <table className="tbl">
        <thead>
          <tr><th>Item</th><th>Product</th><th>Batches</th><th>Physical</th><th>On order</th><th>Total available</th></tr>
        </thead>
        <tbody>
          {shown.map(i => (
            <tr key={i.code}>
              <td data-label="Item"><code>{i.code}</code></td>
              <td data-label="Product">
                {i.name}
                <div className="inv-bar"><span style={{ width: `${Math.max(2, (i.physical / max) * 100)}%` }} /></div>
              </td>
              <td data-label="Batches">{i.batches}</td>
              <td data-label="Physical"><b><CountUp value={qty(i.physical)} /></b></td>
              <td data-label="On order">{i.onOrder ? qty(i.onOrder) : '—'}</td>
              <td data-label="Total available" className={i.available < 0 ? 'neg' : ''}>{qty(i.available)}</td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--dim)' }}>No items match “{q}”.</td></tr>}
        </tbody>
      </table>
    </>
  )
}
