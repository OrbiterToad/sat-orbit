import { useEffect, useRef, useState } from 'react'
import { LocateFixed, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react'
import { formatLatLon } from '../format'
import { StatusMessage } from '../SpacecraftInfo'
import { UseMyLocationButton } from '../panels/UseMyLocationButton'
import type { GroundStations } from './useGroundStations'

export function StationControls({ stations, globeReady, onStartPicking }: {
  stations: GroundStations
  globeReady: boolean
  onStartPicking: () => void
}) {
  const {
    groundStations, groundStationId, setGroundStationId, stationsLoading, stationsError, stationActionError,
    showStationForm, setShowStationForm, stationName, setStationName, stationLatitude, setStationLatitude, stationLongitude, setStationLongitude, stationMinElevation, setStationMinElevation,
    pickingStationLocation, setPicking, mapPickButton, stationNameInput, pickCount, saveGroundStation, deleteGroundStation, editGroundStation, editingStationId, clearForm, deletedStation, undoDelete,
  } = stations
  const form = useRef<HTMLFormElement>(null)
  const shownPick = useRef(pickCount)
  useEffect(() => {
    const scroller = form.current?.closest('[role=tabpanel], .observe-screen')
    if (!form.current || !scroller || shownPick.current === pickCount) return
    shownPick.current = pickCount
    scroller.scrollTop += form.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8
  }, [pickCount])
  const station = groundStations.find((item) => item.id === groundStationId)
  // With a location saved, its passes come first; the ways to add another one open on request.
  const [adding, setAdding] = useState(false)
  const showAdding = groundStations.length === 0 || adding || pickingStationLocation || (showStationForm && editingStationId === null)
  useEffect(() => { setAdding(false) }, [groundStations.length, groundStationId])
  const addingControls = <div className="station-adding">
    <button ref={mapPickButton} disabled={!globeReady} aria-pressed={pickingStationLocation} className={`map-pick-button ${pickingStationLocation?'active':''}`} onClick={()=>{const next=!pickingStationLocation;setPicking(next);if(next)onStartPicking()}}><MapPin size={15}/>{pickingStationLocation?'Cancel picking':'Pick location on map'}</button>
    <UseMyLocationButton stations={stations}/>
    <button type="button" className="station-add" aria-expanded={showStationForm && editingStationId === null} onClick={() => {
      if (showStationForm && editingStationId === null) return clearForm()
      clearForm()
      setShowStationForm(true)
    }}><LocateFixed size={13}/>{showStationForm && editingStationId === null ? 'Cancel' : 'Enter coordinates'}</button>
  </div>
  return <>
    <h1 className="tab-heading">Ground stations</h1>
    {groundStations.length > 0 && <div className="position-card observer-card">
      <div className="station-row">
        <select className="station-select" aria-label="Ground station" value={groundStationId} onChange={(event)=>setGroundStationId(event.target.value?Number(event.target.value):'')}><option value="">Choose a ground station</option>{groundStations.map((item)=><option key={item.id} value={item.id}>{item.name} · {formatLatLon(item.latitude, item.longitude)}</option>)}</select>
        {station && <>
          <button className="station-action" type="button" aria-label={`Edit ${station.name}`} onClick={() => { setAdding(false); editGroundStation(station) }}><Pencil size={15}/></button>
          <button className="station-action station-delete" type="button" aria-label={`Delete ${station.name}`} onClick={() => deleteGroundStation(station.id)}><Trash2 size={15}/></button>
        </>}
      </div>
      {!pickingStationLocation && <button type="button" className="station-add" aria-expanded={showAdding} onClick={() => {
        if (showStationForm) clearForm()
        setAdding(!showAdding)
      }}>{showAdding ? <X size={13}/> : <Plus size={13}/>}{showAdding ? 'Close' : 'Add ground station'}</button>}
    </div>}
    {deletedStation && <p className="station-deleted" role="status">Deleted {deletedStation.name}. <button type="button" onClick={undoDelete}>Undo</button></p>}
    {showAdding && addingControls}
    {showStationForm&&<form ref={form} className="station-form" onSubmit={saveGroundStation} aria-labelledby="station-form-title">
      <div className="station-form-heading"><strong id="station-form-title">{editingStationId === null ? 'New ground station' : 'Edit ground station'}</strong></div>
      <label>Station name<input ref={stationNameInput} required maxLength={80} value={stationName} onChange={(event)=>setStationName(event.target.value)} placeholder="Home"/></label>
      <div className="station-coordinates">
        <label>Latitude<span className="coordinate-input"><input required type="number" inputMode="decimal" min="-90" max="90" step="any" value={stationLatitude} onChange={(event)=>setStationLatitude(event.target.value)} placeholder="47.3769"/><span aria-hidden="true">°</span></span><small>−90 to 90, north is +</small></label>
        <label>Longitude<span className="coordinate-input"><input required type="number" inputMode="decimal" min="-180" max="180" step="any" value={stationLongitude} onChange={(event)=>setStationLongitude(event.target.value)} placeholder="8.5417"/><span aria-hidden="true">°</span></span><small>−180 to 180, east is +</small></label>
      </div>
      <label>Lowest pass height<select value={stationMinElevation} onChange={(event)=>setStationMinElevation(Number(event.target.value))}>
        {[0, 5, 10, 15, 20, 30].map((degrees)=><option key={degrees} value={degrees}>{degrees}° above the horizon{degrees === 10 ? ' (default)' : ''}</option>)}
      </select><small>Passes start once the satellite is this high. Raise it if trees or buildings block the view.</small></label>
      <div className="station-form-actions"><button type="button" className="station-form-cancel" onClick={clearForm}>Cancel</button><button type="submit">Save station</button></div>
      <StatusMessage message={stationActionError} error={Boolean(stationActionError)}/>
    </form>}
    {!showStationForm && <StatusMessage message={stationActionError} error={Boolean(stationActionError)}/>}
  </>
}
