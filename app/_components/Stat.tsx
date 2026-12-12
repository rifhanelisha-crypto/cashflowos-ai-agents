import Link from 'next/link'
import CountUp from './CountUp'

// A single label + value card (the money row + counts). `tone` picks the accent
// colour + icon chip; `sub` is a small context line under the number. Set `yes`
// to give it the clay "needs your attention" look; pass `href` to make the whole
// card a link (e.g. the 🙋 count links to /approvals). Styles: .stat in globals.css.
export default function Stat({
  label,
  value,
  yes,
  href,
  icon,
  sub,
  tone,
}: {
  label: string
  value: string | number
  yes?: boolean
  href?: string
  icon?: string
  sub?: string
  tone?: 'in' | 'out' | 'net' | 'owed' | 'yes'
}) {
  const card = (
    <div className={`stat${tone ? ' t-' + tone : ''}${yes ? ' yes' : ''}${href ? ' link' : ''}`}>
      <div className="stat-head">
        <p className="l">{label}</p>
        {icon && <span className="ico" aria-hidden="true">{icon}</span>}
      </div>
      <p className="v"><CountUp value={value} /></p>
      {sub && <p className="s">{sub}</p>}
    </div>
  )
  if (href) {
    return (
      <Link href={href} style={{ textDecoration: 'none', color: 'inherit' }}>
        {card}
      </Link>
    )
  }
  return card
}
