import { useEffect, useRef, useState } from 'react'
import { ArcType, Cartesian3, Color, ConstantPositionProperty, ConstantProperty, Entity, Ion, Viewer, OpenStreetMapImageryProvider } from 'cesium'
import { Activity, ChevronDown, Crosshair, Database, Globe2, Layers3, LocateFixed, Orbit, Pause, Play, Radio, Search, Settings2, Signal, SkipBack, SkipForward, SlidersHorizontal, Sparkles, ZoomIn, ZoomOut } from 'lucide-react'
import 'cesium/Build/Cesium/Widgets/widgets.css'

type Position = { satellite_id: number; name: string; timestamp: string; latitude: number; longitude: number; altitude_km: number; velocity_km_s: number; ecef_km: number[]; ground_ecef_km: number[]; tle_epoch: string; tle_age_hours: number; orbital_parameters: { inclination_deg: number; orbital_period_minutes: number; apogee_altitude_km: number; perigee_altitude_km: number }; source: string }
type Satellite = { id: number; norad_id: number; name: string; category: string; tle_age_hours: number }
const API = import.meta.env.VITE_API_BASE_URL || '/api'

export default function App() {
  const globeEl = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const satelliteRef = useRef<Entity | null>(null)
  const [position, setPosition] = useState<Position | null>(null)
  const [satellites, setSatellites] = useState<Satellite[]>([])
  const [selectedId, setSelectedId] = useState(25544)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('ALL')
  const [error, setError] = useState('')
  const [follow, setFollow] = useState(false)
  const [showGroundTrack, setShowGroundTrack] = useState(true)
  const [simulationTime, setSimulationTime] = useState(() => new Date())
  const [wallClock, setWallClock] = useState(() => Date.now())
  const [isPlaying, setIsPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const timeBucket = Math.floor(simulationTime.getTime() / 10_000)
  const timeOffset = Math.round((simulationTime.getTime() - wallClock) / 1000)
  const sliderOffset = Math.max(-1800, Math.min(1800, timeOffset))
  const markerPercent = ((sliderOffset + 1800) / 3600) * 100
  const selectedSatellite = satellites.find((satellite) => satellite.id === selectedId)
  const visibleSatellites = satellites.filter((satellite) => (category === 'ALL' || satellite.category === category) && `${satellite.name} ${satellite.norad_id}`.toLowerCase().includes(query.toLowerCase()))

  useEffect(() => {
    if (!globeEl.current) return
    Ion.defaultAccessToken = ''
    const viewer = new Viewer(globeEl.current, { animation: false, timeline: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false, navigationHelpButton: false, fullscreenButton: false, infoBox: false, selectionIndicator: false, skyBox: false, skyAtmosphere: false, baseLayer: false, terrainProvider: undefined })
    viewer.imageryLayers.addImageryProvider(new OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/' }))
    viewer.scene.backgroundColor = Color.fromCssColorString('#070b12')
    viewer.scene.globe.baseColor = Color.fromCssColorString('#111b29')
    viewer.scene.globe.showGroundAtmosphere = false
    viewer.scene.globe.enableLighting = true
    viewer.camera.setView({ destination: Cartesian3.fromDegrees(18, 22, 23_000_000) })
    viewerRef.current = viewer
    return () => { viewer.destroy(); viewerRef.current = null }
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now()
      setWallClock(now)
      if (isPlaying) setSimulationTime((current) => new Date(current.getTime() + speed * 1000))
    }, 1000)
    return () => clearInterval(id)
  }, [isPlaying, speed])

  useEffect(() => {
    let alive = true
    const loadCatalog = async () => {
      try {
        const response = await fetch(`${API}/satellites`)
        if (!response.ok) throw new Error(`Satellite catalogue returned ${response.status}`)
        const data: Satellite[] = await response.json()
        if (alive) {
          setSatellites(data)
          if (data.length && !data.some((item) => item.id === selectedId)) setSelectedId(data[0].id)
        }
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : 'Unable to load satellite catalogue.') }
    }
    loadCatalog()
    const id = window.setInterval(loadCatalog, 60 * 60 * 1000)
    return () => { alive = false; clearInterval(id) }
  }, [])

  useEffect(() => {
    let alive = true
    const update = async () => {
      try {
        const at = encodeURIComponent(simulationTime.toISOString())
        const response = await fetch(`${API}/satellites/${selectedId}/position?at=${at}`)
        if (!response.ok) throw new Error(`Position API returned ${response.status}`)
        const data: Position = await response.json()
        if (!alive) return
        setPosition(data); setError('')
        const viewer = viewerRef.current
        if (!viewer) return
        const p = Cartesian3.fromElements(data.ecef_km[0] * 1000, data.ecef_km[1] * 1000, data.ecef_km[2] * 1000)
        if (!satelliteRef.current) {
        satelliteRef.current = viewer.entities.add({ name: data.name, position: p, point: { pixelSize: 11, color: Color.fromCssColorString('#e9ff70'), outlineColor: Color.fromCssColorString('#e9ff70').withAlpha(.28), outlineWidth: 12 }, label: { text: `${data.name}  ·  ${data.satellite_id}`, font: '600 12px Inter, sans-serif', fillColor: Color.WHITE, outlineColor: Color.fromCssColorString('#070b12'), outlineWidth: 3, style: 2, pixelOffset: new Cartesian3(0, -24, 0), distanceDisplayCondition: undefined } })
        } else satelliteRef.current.position = new ConstantPositionProperty(p)
        satelliteRef.current.name = data.name
        const label = satelliteRef.current.label
        if (label) label.text = new ConstantProperty(`${data.name}  ·  ${data.satellite_id}`)
        viewer.entities.removeById('iss-orbit')
        viewer.entities.removeById('iss-ground-track')
        const orbitResponse = await fetch(`${API}/satellites/${selectedId}/orbit?at=${at}&minutes=100&step_seconds=120`)
        if (orbitResponse.ok && alive) {
          const orbitData = await orbitResponse.json() as {positions: Position[]}
          const coords = orbitData.positions.map((item) => Cartesian3.fromElements(item.ecef_km[0] * 1000, item.ecef_km[1] * 1000, item.ecef_km[2] * 1000))
          const groundCoords = orbitData.positions.map((item) => Cartesian3.fromElements(item.ground_ecef_km[0] * 1000, item.ground_ecef_km[1] * 1000, item.ground_ecef_km[2] * 1000))
          viewer.entities.add({ id: 'iss-orbit', polyline: { positions: coords, width: 2, material: Color.fromCssColorString('#a2b5ce').withAlpha(.48), arcType: ArcType.NONE } })
          viewer.entities.add({ id: 'iss-ground-track', show: showGroundTrack, polyline: { positions: groundCoords, width: 2, material: Color.fromCssColorString('#d4ef75').withAlpha(.8), arcType: ArcType.GEODESIC } })
        }
        if (follow) viewer.camera.flyTo({ destination: Cartesian3.fromElements(p.x * 2.4, p.y * 2.4, p.z * 2.4), duration: 1.3 })
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : 'Unable to load satellite position.') }
    }
    update()
    return () => { alive = false }
  }, [follow, showGroundTrack, selectedId, timeBucket])

  const viewer = () => viewerRef.current
  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Orbit size={21}/></div><div><strong>sat<span>·</span>orbit</strong><small>MISSION CONTROL</small></div></div>
      <div className="top-center"><div className={`live-chip ${isPlaying?'':'paused'}`}><i/> {isPlaying?'SIMULATION RUNNING':'SIMULATION PAUSED'}</div><span className="divider"/><span className="clock">{simulationTime.toISOString().slice(0,19).replace('T',' ')} <em>UTC</em></span></div>
      <div className="top-actions"><button className="icon-button"><Settings2 size={17}/></button><div className="avatar">OT</div></div>
    </header>
    <section className="workspace">
      <aside className="sidebar left-panel">
        <div className="panel-heading"><div><span className="eyebrow">SPACE OBJECTS</span><h2>Satellites <span className="count">{satellites.length.toString().padStart(2,'0')}</span></h2></div><button className="icon-button small"><SlidersHorizontal size={16}/></button></div>
        <label className="search"><Search size={16}/><input value={query} onChange={(event)=>setQuery(event.target.value)} placeholder="Search name or NORAD ID..."/><kbd>{satellites.length}</kbd></label>
        <div className="filter-row">{['ALL','LEO','MEO','GEO'].map((item)=><button key={item} className={`filter ${category===item?'active':''}`} onClick={()=>setCategory(item)}>{item==='ALL'?'All':item} {item==='ALL'&&<span>{satellites.length}</span>}</button>)}</div>
        <div className="section-label">CATALOGUE <span>{visibleSatellites.length} / {satellites.length}</span></div>
        <div className="satellite-list">{visibleSatellites.map((satellite)=><button key={satellite.id} className={`sat-card ${selectedId===satellite.id?'selected':''}`} onClick={()=>setSelectedId(satellite.id)}><span className="sat-icon"><Orbit size={17}/></span><span className="sat-copy"><strong>{satellite.name}</strong><small>NORAD {satellite.norad_id} <i>·</i> {satellite.category}</small></span>{selectedId===satellite.id&&<span className="signal"><Signal size={15}/></span>}</button>)}{!visibleSatellites.length&&<div className="empty-list">No satellites match this filter.</div>}</div>
        <div className="sidebar-bottom"><div className="data-status"><span className="status-icon"><Database size={15}/></span><div><b>ORBITAL DATA</b><small>{position ? `Updated ${Math.max(0, Math.round(position.tle_age_hours))}h ago` : 'Connecting to CelesTrak'}</small></div><span className="status-dot"/></div><div className="source-note">Positions are predictions based on orbital elements, not live satellite telemetry.</div></div>
      </aside>
      <div className="globe-wrap"><div ref={globeEl} className="globe"/><div className="globe-vignette"/>
        <div className="map-label"><Globe2 size={15}/><span>EARTH</span><b>·</b><span>3D VIEW</span></div>
        <div className="map-controls"><button title="Zoom in" onClick={()=>viewer()?.camera.zoomIn(1_500_000)}><ZoomIn size={17}/></button><button title="Zoom out" onClick={()=>viewer()?.camera.zoomOut(1_500_000)}><ZoomOut size={17}/></button><span/><button title="Reset view" onClick={()=>viewer()?.camera.setView({destination: Cartesian3.fromDegrees(18,22,23_000_000)})}><LocateFixed size={16}/></button></div>
        <div className="map-legend"><span><i className="legend-dot"/> POSITION</span><span><i className="legend-line"/> ORBITAL PATH</span><button className={`ground-track-toggle ${showGroundTrack?'active':''}`} onClick={()=>setShowGroundTrack(!showGroundTrack)}><i className="ground-line"/> GROUND TRACK</button></div>
        <button className={`follow-button ${follow?'following':''}`} onClick={()=>setFollow(!follow)}><Crosshair size={15}/>{follow?'FOLLOWING':'FOLLOW SATELLITE'}</button>
        <div className="coordinates">{position ? `${position.latitude.toFixed(2)}° ${position.latitude >= 0?'N':'S'}  /  ${Math.abs(position.longitude).toFixed(2)}° ${position.longitude >= 0?'E':'W'}` : 'ACQUIRING COORDINATES'}</div>
      </div>
      <aside className="sidebar right-panel"><div className="detail-top"><span className="eyebrow">SELECTED OBJECT</span><button className="more">···</button></div><div className="object-title"><div className="large-orbit"><Orbit size={24}/></div><div><h1>{position?.name??selectedSatellite?.name??'Satellite'} <span>({position?.satellite_id??selectedId})</span></h1><div className="object-sub"><span className="live-dot"/> ORBITAL TRACKING <i>·</i> {selectedSatellite?.category??'SATELLITE'}</div></div></div>
        <div className="position-card"><div className="card-head"><span><LocateFixed size={14}/> CURRENT POSITION</span><span className="live-text">● LIVE</span></div><div className="coords-grid"><div><small>LATITUDE</small><strong>{position?`${Math.abs(position.latitude).toFixed(4)}° ${position.latitude>=0?'N':'S'}`:'—'}</strong></div><div><small>LONGITUDE</small><strong>{position?`${Math.abs(position.longitude).toFixed(4)}° ${position.longitude>=0?'E':'W'}`:'—'}</strong></div></div><div className="position-foot"><span>ALTITUDE <b>{position?`${position.altitude_km.toFixed(1)} km`:'—'}</b></span><span>VELOCITY <b>{position?`${position.velocity_km_s.toFixed(2)} km/s`:'—'}</b></span></div></div>
        <div className="section-label details-label">ORBITAL PARAMETERS <ChevronDown size={14}/></div><div className="metric-grid"><div className="metric"><small>INCLINATION</small><strong>{position?.orbital_parameters.inclination_deg.toFixed(2)??'—'}<span>°</span></strong></div><div className="metric"><small>ORBITAL PERIOD</small><strong>{position?.orbital_parameters.orbital_period_minutes.toFixed(1)??'—'} <span>min</span></strong></div><div className="metric"><small>APOGEE</small><strong>{position?.orbital_parameters.apogee_altitude_km.toFixed(0)??'—'} <span>km</span></strong></div><div className="metric"><small>PERIGEE</small><strong>{position?.orbital_parameters.perigee_altitude_km.toFixed(0)??'—'} <span>km</span></strong></div></div>
        <div className="next-pass"><div className="pass-icon"><Radio size={16}/></div><div><small>NEXT VISIBLE PASS</small><strong>Observer location not set</strong></div><button aria-label="Set observer"><LocateFixed size={15}/></button></div>
        <div className="tle-card"><div className="tle-heading"><span><Layers3 size={14}/> ORBITAL ELEMENTS</span><span className="tle-age">AGE {position?`${position.tle_age_hours.toFixed(1)}H`:'—'}</span></div><p>Two-Line Element data from CelesTrak. SGP4 propagation transformed from TEME to Earth-fixed coordinates.</p><div className="tle-provider"><span className="provider-mark"><Sparkles size={12}/></span> CELESTRAK <i/> SGP4</div></div>
        {error&&<div className="error-message">{error}. Ensure the API is running and CelesTrak is reachable.</div>}
      </aside>
    </section>
    <footer className="timeline">
      <div className="time-info"><Activity size={16}/><span>SIM TIME</span><button className="time-step" title="Back one minute" onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()-60_000));setIsPlaying(false)}}><SkipBack size={12}/></button><button className="playback-toggle" title={isPlaying?'Pause':'Resume'} onClick={()=>setIsPlaying(!isPlaying)}>{isPlaying?<Pause size={13}/>:<Play size={13}/>}</button><button className="time-step" title="Forward one minute" onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()+60_000));setIsPlaying(false)}}><SkipForward size={12}/></button><b>{simulationTime.toISOString().slice(11,19)} <em>UTC</em></b><select className="speed-select" aria-label="Simulation speed" value={speed} onChange={(event)=>setSpeed(Number(event.target.value))}><option value={1}>1×</option><option value={10}>10×</option><option value={60}>60×</option><option value={300}>300×</option></select></div>
      <div className="timeline-track"><span className="tick-label start">− 30 MIN</span><div className="track-line"><i/><i/><i/><i/><i/><i/><i/><i/><i/><div className="time-marker" style={{left:`${markerPercent}%`}}><span/></div></div><input className="timeline-slider" aria-label="Simulation time from 30 minutes ago to 30 minutes ahead" type="range" min={-1800} max={1800} step={30} value={sliderOffset} onChange={(event)=>{setSimulationTime(new Date(Date.now()+Number(event.target.value)*1000));setIsPlaying(false)}}/><span className="tick-label end">+ 30 MIN</span></div>
      <button className="now-button" onClick={()=>{setSimulationTime(new Date());setIsPlaying(true)}}><span/> LIVE NOW</button>
    </footer>
  </main>
}
