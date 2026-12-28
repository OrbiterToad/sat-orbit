import type { PassFilters } from '../observation/PassFilters'
import { Activity, Radio } from 'lucide-react'
import { StationControls } from '../observation/StationControls'
import { StatusMessage } from '../SpacecraftInfo'
import { UpcomingPasses } from '../UpcomingPasses'
import { PassReminders } from '../observation/PassAlerts'
import { FarPassesNotice } from './FarSource'
import type { GroundStations } from '../observation/useGroundStations'
import type { PassPredictions } from '../observation/usePassPredictions'

/** The Observation point tab: choose, add, pick on the map or delete ground stations, and see upcoming passes. */
export function ObservationTab({ onObserve, filters, stations, passes, satelliteId, satelliteName, farName, globeReady, onStartPicking, simulationTime }: {
  onObserve?: () => void
  filters: PassFilters
  stations: GroundStations
  passes: PassPredictions
  satelliteId: number
  satelliteName: string | undefined
  /** Set when a far spacecraft or far view is selected: the note saying why passes don't apply to it. */
  farName: string | null
  globeReady: boolean
  /** Picking a location on the map has started. */
  onStartPicking: () => void
  simulationTime: Date
}) {
  const { groundStationId, stationsLoading, stationsError, activeStation } = stations
  const { passWindow, passLoading, passError, refreshPasses } = passes
  return <>
    <StationControls stations={stations} globeReady={globeReady} onStartPicking={onStartPicking}/>
    {onObserve && <button type="button" className="filter open-observe" onClick={onObserve}>Open in Observe</button>}
    <div className="next-pass pass-panel">
      <div className="pass-icon"><Radio size={16}/></div>
      <div className="pass-content">
        <div className="pass-heading"><small>{farName ? 'Upcoming passes' : `Passes of ${satelliteName ?? 'the selected satellite'}`}</small>
          <button aria-label="Refresh predictions" hidden={Boolean(farName)} disabled={groundStationId === ''} aria-disabled={passLoading} onClick={() => { if (!passLoading) refreshPasses() }}><Activity size={13}/></button>
        </div>
        {farName ? <FarPassesNotice note={farName}/> : <>
        <StatusMessage className="pass-result" message={passLoading ? 'Calculating upcoming passes…' : passError || (
          groundStationId === '' ? (!stationsLoading && !stationsError ? 'Choose or add a ground station to predict passes.' : '')
            : passWindow && passWindow.passes.length === 0 ? 'No pass in the next 24 hours.' : ''
        )} error={Boolean(passError)}/>
        {!passLoading && !passError && !!passWindow?.passes.length &&
          <UpcomingPasses filters={filters} satelliteId={satelliteId} predictions={passWindow.passes} at={simulationTime}
            alertContext={{ satelliteName: satelliteName ?? 'Satellite', stationName: activeStation?.name ?? 'your location' }}/>}
        </>}
      </div>
    </div>
    <PassReminders/>
  </>
}
