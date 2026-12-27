import { useEffect, useRef } from 'react'
import { formatLatLon } from '../format'
import { Activity, LocateFixed, MapPin, Radio, Trash2 } from 'lucide-react'
import { StatusMessage } from '../SpacecraftInfo'
import { UpcomingPasses } from '../UpcomingPasses'
import { PassReminders } from '../observation/PassAlerts'
import { UseMyLocationButton } from './UseMyLocationButton'
import { FarPassesNotice } from './FarSource'
import type { GroundStations } from '../observation/useGroundStations'
import type { PassPredictions } from '../observation/usePassPredictions'

/** The Observation point tab: choose, add, pick on the map or delete ground stations, and see upcoming passes. */
export function ObservationTab({ stations, passes, satelliteName, farName, globeReady, onStartPicking, simulationTime }: {
  stations: GroundStations
  passes: PassPredictions
  satelliteName: string | undefined
  /** Set when a far spacecraft or far view is selected: the note saying why passes don't apply to it. */
  farName: string | null
  globeReady: boolean
  /** Picking a location on the map has started. */
  onStartPicking: () => void
  simulationTime: Date
}) {
  const {
    groundStations, groundStationId, setGroundStationId, stationsLoading, stationsError, stationActionError,
    showStationForm, setShowStationForm, stationName, setStationName, stationLatitude, setStationLatitude, stationLongitude, setStationLongitude, stationMinElevation, setStationMinElevation,
    pickingStationLocation, setPicking, mapPickButton, stationNameInput, pickCount, saveGroundStation, deleteGroundStation,
  } = stations
  const { passWindow, passLoading, passError, refreshPasses } = passes
  const form = useRef<HTMLFormElement>(null)
  const shownPick = useRef(pickCount)
  useEffect(() => {
    const scroller = form.current?.closest('[role=tabpanel]')
    if (!form.current || !scroller || shownPick.current === pickCount) return
    shownPick.current = pickCount
    scroller.scrollTop += form.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8
  }, [pickCount])
  return <>
    <h1 className="tab-heading">Ground stations</h1>
    <button ref={mapPickButton} disabled={!globeReady} aria-pressed={pickingStationLocation} className={`map-pick-button ${pickingStationLocation?'active':''}`} onClick={()=>{const next=!pickingStationLocation;setPicking(next);if(next)onStartPicking()}}><MapPin size={15}/>{pickingStationLocation?'Cancel picking':'Pick location on map'}</button>
    <UseMyLocationButton stations={stations}/>
    <div className="position-card observer-card"><select className="station-select" aria-label="Ground station" disabled={stationsLoading || groundStations.length === 0} value={groundStationId} onChange={(event)=>setGroundStationId(event.target.value?Number(event.target.value):'')}><option value="">{stationsLoading ? 'Loading ground stations…' : 'Choose a ground station'}</option>{groundStations.map((station)=><option key={station.id} value={station.id}>{station.name} · {formatLatLon(station.latitude, station.longitude)}</option>)}</select>
      <StatusMessage message={stationsLoading ? 'Loading ground stations…' : stationsError || (groundStations.length === 0 ? 'No ground stations saved.' : '')} error={Boolean(stationsError)}/>
      {groundStationId!==''&&(()=>{const station=groundStations.find((item)=>item.id===groundStationId);return station?<div className="station-summary"><span><small>Passes above {station.min_elevation_deg}°</small></span><button className="station-delete" type="button" aria-label={`Delete ${station.name}`} onClick={()=>deleteGroundStation(station.id)}><Trash2 size={15}/></button></div>:null})()}
      <button className="station-add" onClick={()=>setShowStationForm(!showStationForm)}><LocateFixed size={13}/>{showStationForm?'Cancel':'Add ground station'}</button>
    </div>
    {showStationForm&&<form ref={form} className="station-form" onSubmit={saveGroundStation} aria-labelledby="station-form-title">
      <div className="station-form-heading"><strong id="station-form-title">New ground station</strong></div>
      <label>Station name<input ref={stationNameInput} required maxLength={80} value={stationName} onChange={(event)=>setStationName(event.target.value)} placeholder="Home"/></label>
      <div className="station-coordinates">
        <label>Latitude<span className="coordinate-input"><input required type="number" inputMode="decimal" min="-90" max="90" step="any" value={stationLatitude} onChange={(event)=>setStationLatitude(event.target.value)} placeholder="47.3769"/><span aria-hidden="true">°</span></span><small>−90 to 90, north is +</small></label>
        <label>Longitude<span className="coordinate-input"><input required type="number" inputMode="decimal" min="-180" max="180" step="any" value={stationLongitude} onChange={(event)=>setStationLongitude(event.target.value)} placeholder="8.5417"/><span aria-hidden="true">°</span></span><small>−180 to 180, east is +</small></label>
      </div>
      <label>Lowest pass height<select value={stationMinElevation} onChange={(event)=>setStationMinElevation(Number(event.target.value))}>
        {[0, 5, 10, 15, 20, 30].map((degrees)=><option key={degrees} value={degrees}>{degrees}° above the horizon{degrees === 10 ? ' (default)' : ''}</option>)}
      </select><small>Passes start once the satellite is this high. Raise it if trees or buildings block the view.</small></label>
      <div className="station-form-actions"><button type="button" className="station-form-cancel" onClick={()=>setShowStationForm(false)}>Cancel</button><button type="submit">Save station</button></div>
      <StatusMessage message={stationActionError} error={Boolean(stationActionError)}/>
    </form>}
    <div className="next-pass pass-panel">
      <div className="pass-icon"><Radio size={16}/></div>
      <div className="pass-content">
        <div className="pass-heading"><small>{farName ? 'Upcoming passes' : `Passes of ${satelliteName ?? 'the selected satellite'}`}</small>
          <button aria-label="Refresh predictions" hidden={Boolean(farName)} disabled={groundStationId === ''} aria-disabled={passLoading} onClick={() => { if (!passLoading) refreshPasses() }}><Activity size={13}/></button>
        </div>
        {farName ? <FarPassesNotice note={farName}/> : <>
        <StatusMessage className="pass-result" message={passLoading ? 'Calculating upcoming passes…' : passError || (
          groundStationId === '' ? (!stationsLoading && !stationsError ? 'Choose or add a ground station to predict passes.' : '')
            : passWindow && passWindow.passes.length === 0 ? 'No pass above the elevation mask in 24 h.' : ''
        )} error={Boolean(passError)}/>
        {!passLoading && !passError && !!passWindow?.passes.length &&
          <UpcomingPasses predictions={passWindow.passes} at={simulationTime}
            alertContext={{ satelliteName: satelliteName ?? 'Satellite', stationName: groundStations.find((station) => station.id === groundStationId)?.name ?? 'your location' }}/>}
        </>}
      </div>
    </div>
    <PassReminders/>
    {!showStationForm && <StatusMessage message={stationActionError} error={Boolean(stationActionError)}/>}
  </>
}
