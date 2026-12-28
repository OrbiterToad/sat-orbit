import { Orbit, Telescope } from 'lucide-react'
import type { View } from './view'
import './views.css'

export type Navigation = { view: View; onNavigate: (view: View) => void }

export function ViewNavigation({ view, onNavigate }: Navigation) {
  return <nav className="view-navigation" aria-label="Main">
    <button type="button" className={`filter ${view === 'explore' ? 'active' : ''}`}
      aria-current={view === 'explore' ? 'page' : undefined} onClick={() => onNavigate('explore')}>
      <Orbit size={16} aria-hidden="true"/>Explore
    </button>
    <button type="button" className={`filter ${view === 'observe' ? 'active' : ''}`}
      aria-current={view === 'observe' ? 'page' : undefined} onClick={() => onNavigate('observe')}>
      <Telescope size={16} aria-hidden="true"/>Observe
    </button>
  </nav>
}
