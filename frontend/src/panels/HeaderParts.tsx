import type { ReactNode } from 'react'
import '../catalogue/catalogue-row.css'

/**
 * The details header shared by every kind of object: the name, then the catalogue row's second line
 * (where it is, in the same coloured style, · its ID), then any warning badges in the catalogue's boxed style.
 */
export function ObjectTitle({ name, where, id, badges, share }: {
  name: string
  where: ReactNode
  id?: string | null
  badges?: ReactNode[]
  share?: ReactNode
}) {
  const shown = (badges ?? []).filter(Boolean)
  return <div className="object-title">
    <div>
      <h1>{name}</h1>
      <div className="object-sub">
        <span className="row-where">{where}</span>
        {id && <><i>·</i><span className="object-id">{id}</span></>}
        {shown.length > 0 && <span className="object-badges">{shown}</span>}
      </div>
    </div>
    {share}
  </div>
}

export type Measurement = { label: string; value: string | null; title?: string }

/** The three headline numbers under the title. Each is shown here only, not again lower in the panel. */
export function Measurements({ items }: { items: Measurement[] }) {
  return <dl className="object-measurements">
    {items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd title={item.title}>{item.value ?? '—'}</dd></div>)}
  </dl>
}
