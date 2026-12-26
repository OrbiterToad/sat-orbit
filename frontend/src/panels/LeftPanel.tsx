import type { KeyboardEvent, ReactNode } from 'react'
import { List, Settings2 } from 'lucide-react'
import type { LeftTab } from '../mobile/useMobileSheet'
import './left-panel.css'

const leftTabs = [
  { id: 'catalogue', label: 'Catalogue', Icon: List },
  { id: 'settings', label: 'Settings', Icon: Settings2 },
] as const satisfies readonly { id: LeftTab; label: string; Icon: typeof List }[]

/** The left sidebar: the catalogue and the settings as two tabs. Phones switch between them in the sheet's bar instead. */
export function LeftPanel({ tab, onTabChange, mobileOpen, catalogue, settings }: {
  tab: LeftTab
  onTabChange: (tab: LeftTab) => void
  mobileOpen: boolean
  catalogue: ReactNode
  settings: ReactNode
}) {
  const handleTabKeys = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = event.key === 'Home' ? 'catalogue' : event.key === 'End' ? 'settings'
      : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? (tab === 'catalogue' ? 'settings' : 'catalogue') : null
    if (!next) return
    event.preventDefault()
    onTabChange(next)
    document.getElementById(`left-tab-${next}`)?.focus()
  }

  return <aside id="satellite-catalogue" aria-label="Catalogue and settings" tabIndex={-1}
    className={`sidebar left-panel ${mobileOpen ? 'mobile-panel-open' : ''}`}>
    <div className="left-tabs" role="tablist" aria-label="Catalogue and settings">
      {leftTabs.map(({ id, label, Icon }) => <button key={id} type="button" id={`left-tab-${id}`} role="tab" aria-controls={`left-panel-${id}`}
        aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onKeyDown={handleTabKeys} onClick={() => onTabChange(id)}>
        <Icon size={16} aria-hidden="true"/> {label}
      </button>)}
    </div>
    {/* The catalogue stays mounted, so its search and filters survive a look at the settings and the globe keeps its dots. */}
    <div role="tabpanel" id="left-panel-catalogue" aria-label="Catalogue" hidden={tab !== 'catalogue'}>{catalogue}</div>
    <div role="tabpanel" id="left-panel-settings" aria-label="Settings" hidden={tab !== 'settings'} tabIndex={0}>{tab === 'settings' && settings}</div>
  </aside>
}
