import { Maximize2, Minimize2, Orbit, Settings2 } from 'lucide-react'
import { SatelliteSwitcher } from './SatelliteSwitcher'
import type { Satellite as CatalogueSatellite } from './satelliteSearch'
import type { SimulationClock } from './timeline/useSimulationClock'

/** The brand, the UTC and local simulation clocks, the quick switcher, globe view and settings. */
export function TopBar({ clock, satellites, recentIds, selectedId, catalogLoading, onSelect, globeReady, globeOnly, onToggleGlobeOnly, onOpenSettings }: {
  clock: SimulationClock
  satellites: CatalogueSatellite[]
  recentIds: number[]
  selectedId: number
  catalogLoading: boolean
  onSelect: (id: number) => void
  globeReady: boolean
  globeOnly: boolean
  onToggleGlobeOnly: () => void
  onOpenSettings: () => void
}) {
  const { viewingSimulatedTime, simulationIsoTime, localSimulationTime } = clock
  return <header className="topbar">
    <div className="brand"><div className="brand-mark"><Orbit size={21}/></div><div><strong>sat<span>·</span>orbit</strong></div></div>
    <div className="top-center">
      <div className={`live-chip ${viewingSimulatedTime ? 'paused' : ''}`}>
        <i/> {viewingSimulatedTime ? 'Viewing simulated time' : 'Current time'}
      </div>
      <span className="divider"/>
      <div className="clock simulation-clock">
        <span><time dateTime={simulationIsoTime}>{simulationIsoTime.slice(0, 19).replace('T', ' ')}</time> <em>UTC</em></span>
        <span className="clock-local"><time dateTime={simulationIsoTime}>{localSimulationTime.stamp}</time> <em>{localSimulationTime.zone}</em></span>
      </div>
    </div>
    <div className="top-actions">
      <SatelliteSwitcher satellites={satellites} recentIds={recentIds} currentId={selectedId} loading={catalogLoading}
        onSelect={onSelect}/>
      <button type="button" className="icon-button globe-view-button" aria-label="Globe view" disabled={!globeReady}
        aria-pressed={globeOnly} aria-controls="satellite-catalogue satellite-details"
        title={globeOnly ? 'Restore catalogue and details' : 'Hide catalogue and details'}
        onClick={onToggleGlobeOnly}>
        {globeOnly ? <Minimize2 size={17} aria-hidden="true"/> : <Maximize2 size={17} aria-hidden="true"/>}
      </button>
      <button className="icon-button" aria-label="Settings" aria-haspopup="dialog" onClick={onOpenSettings}><Settings2 size={17}/></button>
    </div>
  </header>
}
