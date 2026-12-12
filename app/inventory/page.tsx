import { supabase, supabaseConfigured } from '@/lib/supabase'
import Stat from '@/app/_components/Stat'
import Empty from '@/app/_components/Empty'
import InventoryTable, { type ItemRow } from './InventoryTable'

export const dynamic = 'force-dynamic'

type Line = { item_code: string; product_name: string | null; batch: string | null; physical: number; on_order: number; total_available: number; snapshot_date: string; source: string | null }

// Reads every batch line of the latest stock snapshot (in pages of 1,000 —
// Supabase's per-request cap) and rolls them up to one row per item.
async function getLatest(): Promise<{ snap: string | null; source: string | null; lines: Line[] }> {
  const { data: top } = await supabase.from('inventory_items').select('snapshot_date').order('snapshot_date', { ascending: false }).limit(1)
  const snap = top?.[0]?.snapshot_date ?? null
  if (!snap) return { snap: null, source: null, lines: [] }
  const lines: Line[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('inventory_items')
      .select('item_code, product_name, batch, physical, on_order, total_available, snapshot_date, source')
      .eq('snapshot_date', snap).order('id').range(from, from + 999)
    if (error) { console.warn('[CFO] inventory read failed:', error.message); break }
    lines.push(...((data ?? []) as Line[]))
    if (!data || data.length < 1000) break
  }
  return { snap, source: lines[0]?.source ?? null, lines }
}

const qty = (n: number) => n.toLocaleString('en-MY', { maximumFractionDigits: 1 })

export default async function Inventory() {
  if (!supabaseConfigured) return <Empty />
  const { snap, source, lines } = await getLatest()

  const byItem = new Map<string, ItemRow>()
  for (const l of lines) {
    const r = byItem.get(l.item_code) ?? { code: l.item_code, name: l.product_name ?? '—', batches: 0, physical: 0, onOrder: 0, available: 0 }
    r.batches += 1
    r.physical += Number(l.physical) || 0
    r.onOrder += Number(l.on_order) || 0
    r.available += Number(l.total_available) || 0
    byItem.set(l.item_code, r)
  }
  const items = [...byItem.values()].sort((a, b) => b.physical - a.physical)
  const total = items.reduce((s, i) => s + i.physical, 0)
  const onOrder = items.reduce((s, i) => s + i.onOrder, 0)

  return (
    <>
      <h1 className="ph">Inventory 📦</h1>
      <p className="cap">
        {snap
          ? <>On-hand stock as of <b>{new Date(snap).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })}</b> · {source}</>
          : 'No stock snapshot imported yet.'}
      </p>
      {snap && (
        <>
          <div className="grid">
            <Stat label="Items" value={items.length} sub="different products" />
            <Stat label="Batches" value={lines.length.toLocaleString('en-MY')} sub="batch lines in stock" />
            <Stat label="Physical stock" value={qty(total)} sub="total quantity (units as in source)" />
            <Stat label="On order" value={qty(onOrder)} sub="coming in" yes={onOrder > 0} />
          </div>
          <InventoryTable items={items} />
        </>
      )}
    </>
  )
}
