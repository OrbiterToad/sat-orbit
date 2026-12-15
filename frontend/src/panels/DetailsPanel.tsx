import type { KeyboardEvent, ReactNode } from 'react'
import { Images, Info, MapPin, Orbit, Satellite } from 'lucide-react'
import type { Position } from '../api'
import type { DataSource } from '../preferences'
import type { Satellite as CatalogueSatellite } from '../satelliteSearch'

export const detailTabs = [
  { id: 'object', label: 'Selected object', Icon: Satellite },
  { id: 'images', label: 'Images', Icon: Images },
  { id: 'planets', label: 'Planets', Icon: Orbit },
  { id: 'observation', label: 'Observation point', Icon: MapPin },
  { id: 'about', label: 'About', Icon: Info },
] as const
export type DetailTab = (typeof detailTabs)[number]['id']

/** The selected Earth satellite as the panels show it. */
export type SelectedSatellite = {
  selectedId: number
  dataSource: DataSource
  selectedName: string
  /** The catalogue entry, once the catalogue has loaded. */
  selectedSatellite: CatalogueSatellite | undefined
  /** The latest predicted position, once it has loaded. */
  selectedPosition: Position | null
}

/** The right-hand panel: icon tabs, the pinned object header and the five tab panels. */
export function DetailsPanel({ rightTab, onTabChange, mobileOpen, mobileFull, handle, header, object, images, planets, observation, about }: {
  rightTab: DetailTab
  onTabChange: (tab: DetailTab) => void
  mobileOpen: boolean
  mobileFull: boolean
  handle: ReactNode
  /** Shown above the Selected object and Images tabs. */
  header: ReactNode
  object: ReactNode
  images: ReactNode
  planets: ReactNode
  observation: ReactNode
  about: ReactNode
}) {
  const handleTabKeys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (index + detailTabs.length - 1) % detailTabs.length; break
      case 'ArrowRight': next = (index + 1) % detailTabs.length; break
      case 'Home': next = 0; break
      case 'End': next = detailTabs.length - 1; break
      default: return
    }
    event.preventDefault()
    onTabChange(detailTabs[next].id)
    document.getElementById(`tab-${detailTabs[next].id}`)?.focus()
  }

  return <aside id="satellite-details" aria-label="Satellite details" tabIndex={-1}
    className={`sidebar right-panel ${rightTab === 'images' ? 'imagery-panel' : ''} ${mobileOpen ? 'mobile-panel-open' : ''} ${mobileFull ? 'sheet-full' : ''}`}>
    {handle}
    <div className="details-header">
      <nav className="detail-tabs" id="information-tabs" tabIndex={-1} role="tablist" aria-label="Information panels">
        {detailTabs.map(({ id, label, Icon }, index) => <button key={id} id={`tab-${id}`} role="tab" aria-controls={`panel-${id}`} aria-selected={rightTab === id} aria-label={label} title={label} tabIndex={rightTab === id ? 0 : -1} className={rightTab === id ? 'active' : ''} onKeyDown={(event) => handleTabKeys(event, index)} onClick={() => onTabChange(id)}><Icon size={17}/></button>)}
      </nav>
      {(rightTab === 'object' || rightTab === 'images') && header}
    </div>
    <div role="tabpanel" id="panel-object" aria-labelledby="tab-object" hidden={rightTab !== 'object'} tabIndex={0}>{rightTab === 'object' && object}</div>
    <div role="tabpanel" id="panel-images" aria-labelledby="tab-images" hidden={rightTab !== 'images'} tabIndex={0}>
      {images}
    </div>
    <div role="tabpanel" id="panel-planets" aria-labelledby="tab-planets" hidden={rightTab !== 'planets'} tabIndex={0}>{rightTab === 'planets' && planets}</div>
    <div role="tabpanel" id="panel-observation" aria-labelledby="tab-observation" hidden={rightTab !== 'observation'} tabIndex={0}>{rightTab === 'observation' && observation}</div>
    <div role="tabpanel" id="panel-about" aria-labelledby="tab-about" hidden={rightTab !== 'about'} tabIndex={0}>{rightTab === 'about' && about}</div>
  </aside>
}
