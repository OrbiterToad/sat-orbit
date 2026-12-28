import type { RefObject } from 'react'
import { formatLocalTime } from './SimulationTimePicker'
import { ViewNavigation, type Navigation } from './navigation/ViewNavigation'
import { Maximize2, Minimize2, Settings2 } from 'lucide-react'
import { BrandIcon } from './BrandIcon'
import { FeedbackButton } from './feedback/FeedbackButton'
import { NewVersionButton } from './NewVersionButton'
import { SatelliteSwitcher } from './SatelliteSwitcher'
import type { Satellite as CatalogueSatellite } from './satelliteSearch'
import type { SimulationClock } from './timeline/useSimulationClock'
import type { FarRow } from './catalogue/farRows'
import type { FarTarget } from './lagrange'

/** The brand, the local and UTC simulation clocks, the quick switcher, feedback and globe view. */
export function TopBar({ switcherTrigger, navigation, observeTime, simulated, clock, satellites, farRows, recentIds, selectedId, catalogLoading, onSelect, onSelectFar, globeReady, globeOnly, onToggleGlobeOnly, onSettings }: {
  switcherTrigger: RefObject<HTMLButtonElement>
  navigation?: Navigation
  observeTime?: Date
  simulated?: boolean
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
  /** Phones keep the panel tabs inside the closed sheet, so the settings get a button here. */
  onSettings: () => void
}) {
  const timeSimulation = clock.enabled
  const viewingSimulatedTime = observeTime ? simulated : clock.viewingSimulatedTime
  const simulationIsoTime = observeTime?.toISOString() ?? clock.simulationIsoTime
  const localSimulationTime = observeTime ? formatLocalTime(observeTime) : clock.localSimulationTime
  return <header className="topbar">
    <div className="brand"><div className="brand-mark"><BrandIcon/></div><div><strong>sat<span>·</span>orbit</strong></div>
      {navigation && <ViewNavigation {...navigation}/>}
    </div>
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
      <NewVersionButton timeLinkParam={clock.timeLinkParam}/>
      <SatelliteSwitcher switcherTrigger={switcherTrigger} earthOnly={!!observeTime} satellites={satellites} farRows={farRows} recentIds={recentIds} currentId={selectedId} loading={catalogLoading}
        onSelect={onSelect} onSelectFar={onSelectFar}/>
      <button type="button" className="icon-button topbar-settings" aria-label="Settings" onClick={onSettings}><Settings2 size={17} aria-hidden="true"/></button>
      <FeedbackButton/>
      <button type="button" className="icon-button globe-view-button" aria-label="Globe view" disabled={!globeReady || navigation?.view === 'observe'}
        aria-pressed={globeOnly} aria-controls={`satellite-catalogue satellite-details${timeSimulation ? ' simulation-controls' : ''}`}
        onClick={onToggleGlobeOnly}>
        {globeOnly ? <Minimize2 size={17} aria-hidden="true"/> : <Maximize2 size={17} aria-hidden="true"/>}
      </button>
    </div>
  </header>
}
