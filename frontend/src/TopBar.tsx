import { Maximize2, Minimize2, Settings2 } from 'lucide-react'
import { BrandIcon } from './BrandIcon'
import { SatelliteSwitcher } from './SatelliteSwitcher'
import type { Satellite as CatalogueSatellite } from './satelliteSearch'
import type { SimulationClock } from './timeline/useSimulationClock'
import type { FarRow } from './catalogue/farRows'
import type { FarTarget } from './lagrange'

/** The brand, the local and UTC simulation clocks, the quick switcher, globe view and settings. */
export function TopBar({ clock, satellites, farRows, recentIds, selectedId, catalogLoading, onSelect, onSelectFar, globeReady, globeOnly, onToggleGlobeOnly, onOpenSettings }: {
  clock: SimulationClock
  satellites: CatalogueSatellite[]
  farRows: FarRow[]
  recentIds: number[]
  selectedId: number
  catalogLoading: boolean
  onSelect: (id: number) => void
  onSelectFar: (target: FarTarget) => void
  globeReady: boolean
  globeOnly: boolean
  onToggleGlobeOnly: () => void
  onOpenSettings: () => void
}) {
  const { enabled: timeSimulation, viewingSimulatedTime, simulationIsoTime, localSimulationTime } = clock
  return <header className="topbar">
    <div className="brand"><div className="brand-mark"><BrandIcon/></div><div><strong>sat<span>·</span>orbit</strong></div></div>
    <div className="top-center">
      <div className={`live-chip ${viewingSimulatedTime ? 'paused' : ''}`}>
        <i/> {viewingSimulatedTime ? 'Viewing simulated time' : 'Current time'}
      </div>
      <span className="divider"/>
      <div className="clock simulation-clock">
        {/* Local time first and UTC in grey, as everywhere else; one line when local time is UTC. */}
        <span><time dateTime={simulationIsoTime}>{localSimulationTime.stamp}</time> <em>{localSimulationTime.zone}</em></span>
        {localSimulationTime.stamp !== simulationIsoTime.slice(0, 19).replace('T', ' ') &&
          <span className="clock-local"><time dateTime={simulationIsoTime}>{simulationIsoTime.slice(0, 19).replace('T', ' ')}</time> <em>UTC</em></span>}
      </div>
    </div>
    <div className="top-actions">
      <SatelliteSwitcher satellites={satellites} farRows={farRows} recentIds={recentIds} currentId={selectedId} loading={catalogLoading}
        onSelect={onSelect} onSelectFar={onSelectFar}/>
      <button type="button" className="icon-button globe-view-button" aria-label="Globe view" disabled={!globeReady}
        aria-pressed={globeOnly} aria-controls={`satellite-catalogue satellite-details${timeSimulation ? ' simulation-controls' : ''}`}
        title={`${globeOnly ? 'Show' : 'Hide'} panels${timeSimulation ? ' and time controls' : ''}`}
        onClick={onToggleGlobeOnly}>
        {globeOnly ? <Minimize2 size={17} aria-hidden="true"/> : <Maximize2 size={17} aria-hidden="true"/>}
      </button>
      <button className="icon-button" aria-label="Settings" aria-haspopup="dialog" onClick={onOpenSettings}><Settings2 size={17}/></button>
    </div>
  </header>
}
