'use client'
import { useEffect, useState } from 'react'

// Counts a number up from 0 when it first appears, keeping whatever text sits
// around it: "RM 23,100" → counts 0…23,100 and keeps "RM ". Respects the
// phone's "reduce motion" setting (shows the final value straight away).
const DURATION = 700

function parse(text: string) {
  const m = text.match(/^(.*?)(-?[\d,]+(?:\.\d+)?)(.*)$/)
  if (!m) return null
  const raw = m[2].replace(/,/g, '')
  const decimals = raw.includes('.') ? raw.split('.')[1].length : 0
  return { prefix: m[1], target: Number(raw), decimals, suffix: m[3] }
}

export default function CountUp({ value }: { value: string | number }) {
  const text = String(value)
  const p = parse(text)
  const [shown, setShown] = useState(p ? 0 : null)

  useEffect(() => {
    if (!p) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(p.target); return }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION)
      const eased = 1 - Math.pow(1 - t, 3) // ease-out
      setShown(p.target * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    // Backup: if the tab is in the background (no animation frames), still land on the real number.
    const finish = setTimeout(() => setShown(p.target), DURATION + 100)
    return () => { cancelAnimationFrame(raf); clearTimeout(finish) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!p || shown === null) return <>{text}</>
  const num = (shown >= p.target ? p.target : shown).toLocaleString('en-MY', {
    minimumFractionDigits: p.decimals,
    maximumFractionDigits: p.decimals,
  })
  return <>{p.prefix}{num}{p.suffix}</>
}
