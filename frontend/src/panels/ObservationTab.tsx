import { Activity, LocateFixed, MapPin, Radio, Trash2 } from 'lucide-react'
import { StatusMessage } from '../SpacecraftInfo'
import { UpcomingPasses } from '../UpcomingPasses'
import type { GroundStations } from '../observation/useGroundStations'
import type { PassPredictions } from '../observation/usePassPredictions'

/** The Observation point tab: choose, add, pick on the map or delete ground stations, and see upcoming passes. */
export function ObservationTab({ stations, passes, satelliteName, globeReady, onStartPicking, simulationTime }: {
  stations: GroundStations
  passes: PassPredictions
  satelliteName: string | undefined
  globeReady: boolean
  /** Picking a location on the map has started. */
  onStartPicking: () => void
  simulationTime: Date
}) {
  const {
    groundStations, groundStationId, setGroundStationId, stationsLoading, stationsError, stationActionError,
    showStationForm, setShowStationForm, stationName, setStationName, stationLatitude, setStationLatitude, stationLongitude, setStationLongitude,
    pickingStationLocation, setPicking, mapPickButton, stationNameInput, saveGroundStation, deleteGroundStation,
  } = stations
  const { passWindow, passLoading, passError, refreshPasses } = passes
  return <>
    <h2 className="tab-heading">Ground stations</h2><p className="tab-description">Choose an observer location to calculate when {satelliteName??'the selected satellite'} rises above the horizon.</p>
    <button ref={mapPickButton} disabled={!globeReady} aria-pressed={pickingStationLocation} className={`map-pick-button ${pickingStationLocation?'active':''}`} onClick={()=>{const next=!pickingStationLocation;setPicking(next);if(next)onStartPicking()}}><MapPin size={15}/>{pickingStationLocation?'Click the globe to set location':'Pick location on map'}</button>
    <div className="position-card observer-card"><label className="station-label">Active station<select className="station-select" aria-label="Ground station" disabled={stationsLoading || groundStations.length === 0} value={groundStationId} onChange={(event)=>setGroundStationId(event.target.value?Number(event.target.value):'')}><option value="">{stationsLoading ? 'Loading observer locations…' : 'Choose an observer location'}</option>{groundStations.map((station)=><option key={station.id} value={station.id}>{station.name} · {station.latitude.toFixed(2)}°, {station.longitude.toFixed(2)}°</option>)}</select></label>
      <StatusMessage message={stationsLoading ? 'Loading observer locations…' : stationsError || (groundStations.length === 0 ? 'No observer locations saved.' : '')} error={Boolean(stationsError)}/>
      {groundStationId!==''&&(()=>{const station=groundStations.find((item)=>item.id===groundStationId);return station?<div className="station-summary"><MapPin size={15}/><span><strong>{station.name}</strong><small>{station.latitude.toFixed(4)}°, {station.longitude.toFixed(4)}° · min elevation {station.min_elevation_deg}°</small></span><button className="station-delete" type="button" aria-label={`Delete ${station.name}`} title="Delete station" onClick={()=>deleteGroundStation(station.id)}><Trash2 size={15}/></button></div>:null})()}
      <button className="station-add" onClick={()=>setShowStationForm(!showStationForm)}><LocateFixed size={13}/>{showStationForm?'Cancel':'Add ground station'}</button>
    </div>
    {showStationForm&&<form className="station-form" onSubmit={saveGroundStation}><label>Station name<input ref={stationNameInput} required maxLength={80} value={stationName} onChange={(event)=>setStationName(event.target.value)} placeholder="Home observer"/></label><div className="station-coordinates"><label>Latitude<input required type="number" min="-90" max="90" step="any" value={stationLatitude} onChange={(event)=>setStationLatitude(event.target.value)} placeholder="47.3769"/></label><label>Longitude<input required type="number" min="-180" max="180" step="any" value={stationLongitude} onChange={(event)=>setStationLongitude(event.target.value)} placeholder="8.5417"/></label></div><button type="submit">Save station</button><StatusMessage message={stationActionError} error={Boolean(stationActionError)}/></form>}
    <div className="next-pass pass-panel">
      <div className="pass-icon"><Radio size={16}/></div>
      <div className="pass-content">
        <div className="pass-heading"><small>Upcoming visible passes</small>
          <button title="Refresh predictions" aria-label="Refresh predictions" disabled={groundStationId === '' || passLoading} onClick={refreshPasses}><Activity size={13}/></button>
        </div>
        <StatusMessage className="pass-result" message={passLoading ? 'Calculating upcoming passes…' : passError || (
          groundStationId === '' ? (!stationsLoading && !stationsError ? 'Choose or add an observer to predict passes.' : '')
            : passWindow && passWindow.passes.length === 0 ? 'No pass above the elevation mask in 24h.' : ''
        )} error={Boolean(passError)}/>
        {!passLoading && !passError && !!passWindow?.passes.length &&
          <UpcomingPasses predictions={passWindow.passes} at={simulationTime}
            alertContext={{ satelliteName: satelliteName ?? 'Satellite', stationName: groundStations.find((station) => station.id === groundStationId)?.name ?? 'your location' }}/>}
      </div>
    </div>
    {!showStationForm && <StatusMessage message={stationActionError} error={Boolean(stationActionError)}/>}
  </>
}
