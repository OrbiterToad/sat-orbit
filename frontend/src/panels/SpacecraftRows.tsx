import { ChevronRight } from 'lucide-react'

/** The spacecraft at a planet, a moon or a Lagrange point, one row each. Pick one to fly to it. */
export function SpacecraftRows({ items, onSelect }: { items: { id: number; name: string }[]; onSelect: (id: number) => void }) {
  return <ul className="planet-spacecraft">
    {items.map((item) => <li key={item.id}><button type="button" onClick={() => onSelect(item.id)}>
      <span><strong>{item.name}</strong></span>
      <ChevronRight size={15} aria-hidden="true"/>
    </button></li>)}
  </ul>
}
