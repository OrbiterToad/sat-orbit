import { useEffect, useState, type RefObject } from 'react'
import type { SurfaceKind } from '../deepSpace'
import { SurfaceIcon } from '../far/SurfaceIcons'
import { ChevronDown, Crosshair, Info, Layers, LocateFixed, MapPin, Satellite, ZoomIn, ZoomOut } from 'lucide-react'
import { orbitColors } from '../orbitPath'
import { isLagrangeTarget, type FarTarget } from '../lagrange'
import { PlanetPicker } from './PlanetPicker'
import type { DeepPreset } from '../deepSpace'
import type { Position } from '../api'
import { StatusMessage } from '../SpacecraftInfo'
import { homeView, type Globe } from './useGlobe'
import { stationColors, stationPinImage } from './stationMarkers'
import { catalogueDotColor } from './catalogueDots'
import { planetName } from '../far/planetBodies'
import { ScaleBar } from './ScaleBar'

/** Short name of the current view for the phone "View" menu button. */
function viewName(farTarget: FarTarget | null, farView: boolean, use2D: boolean) {
  if (!farTarget) return farView ? 'Sun-centred' : use2D ? 'Earth · 2D' : 'Earth · 3D'
  switch (farTarget.kind) {
    case 'planet': return planetName(farTarget.planet)
    case 'preset': return farTarget.preset === 'inner' ? 'Inner planets' : farTarget.preset === 'outer' ? 'Outer planets' : 'Heliosphere'
    case 'point': return farTarget.point === 'both' ? 'L1 + L2' : farTarget.point
    default: return isLagrangeTarget(farTarget) ? 'L1 / L2' : 'Deep space'
  }
}

type MapOverlayProps = {
  globe: Globe
  markerRef: RefObject<HTMLDivElement>
  /** Rovers and landers get their own marker icon. */
  markerSurface?: SurfaceKind | null
  markerLabel: string
  pickingStationLocation: boolean
  farTarget: FarTarget | null
  onFarTarget: (target: FarTarget) => void
  /** The Sun-centred view is showing. */
  inertialView: boolean
  /** Any far-space view is showing. */
  farView: boolean
  autoInertial: boolean
  use2D: boolean
  onUse2D: (value: boolean) => void
  reducedMotion: boolean
  follow: boolean
  onFollow: (value: boolean) => void
  orbitReady: boolean
  onFitOrbit: () => void
  hasPosition: boolean
  onFindSatellite: () => void
  onFindSpacecraft: () => void
  onGoHome: () => void
  showPlanetOrbits: boolean
  showHalos: boolean
  /** The catalogue's dots are on, so the legend names them. */
  showCatalogueDots: boolean
  showObserver: boolean
  showGroundTrack: boolean
  onShowGroundTrack: (value: boolean) => void
  visibilityMessage: string
  onRetryMap: () => void
  orbitMessage: string
  orbitError: string
  position: Position | null
}

/** Everything drawn over the globe once it is running: the spacecraft marker, map toolbar, legend and map status. */
export function MapOverlay(props: MapOverlayProps) {
  const {
    globe, markerRef, markerSurface, markerLabel, pickingStationLocation, farTarget, onFarTarget, inertialView, farView, autoInertial,
    use2D, onUse2D, reducedMotion, follow, onFollow, orbitReady, onFitOrbit, hasPosition, onFindSatellite, onFindSpacecraft, onGoHome,
    showPlanetOrbits, showHalos, showCatalogueDots, showObserver, showGroundTrack, onShowGroundTrack, visibilityMessage, onRetryMap,
    orbitMessage, orbitError, position,
  } = props
  const { mapError, mapLoading } = globe
  const viewer = () => globe.viewerRef.current
  // Phones fold the view buttons and the planet picker into one menu; wide screens show them in a row.
  const [viewMenuOpen, setViewMenuOpen] = useState(false)
  const [legendOpen, setLegendOpen] = useState(false)
  useEffect(() => {
    if (!viewMenuOpen) return
    const close = (event: PointerEvent) => {
      if (!(event.target as Element | null)?.closest('.map-toolbar')) setViewMenuOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [viewMenuOpen])
  return <>
    <div key={markerLabel} ref={markerRef} className="spacecraft-marker" hidden aria-hidden="true">
      <span className="spacecraft-marker-icon">{markerSurface ? <SurfaceIcon kind={markerSurface} size={14}/> : <Satellite size={14}/>}</span>
      <span className="spacecraft-marker-label">{markerLabel}</span>
    </div>
    {pickingStationLocation&&<div className="map-center-target" aria-hidden="true"><Crosshair size={22}/></div>}
    {isLagrangeTarget(farTarget) && <div className="frame-label" role="status">Sun–Earth rotating view <span>Turns with the Sun–Earth line · the Sun lies beyond L1</span></div>}
    {pickingStationLocation&&<div className="map-pick-hint"><MapPin size={15}/> Click the map or press Enter to pick its center</div>}
    <div className="map-toolbar" role="group" aria-label="Map controls">
      <button type="button" className="map-controls map-view-toggle" aria-expanded={viewMenuOpen} aria-controls="map-view-menu"
        onClick={() => setViewMenuOpen((open) => !open)}>
        <Layers size={15} aria-hidden="true"/><span className="sr-only">View: </span>{viewName(farTarget, farView, use2D)}<ChevronDown size={15} aria-hidden="true"/>
      </button>
      <div className="map-view-menu" id="map-view-menu" data-open={viewMenuOpen}
        onClick={(event) => { if ((event.target as HTMLElement).closest('button')) setViewMenuOpen(false) }}
        onChange={() => setViewMenuOpen(false)}>
      <div className="map-controls map-view-controls">
        {/* 2D only exists near Earth, so far views leave the 2D/3D switch out. */}
        {!farView && <>
          <button type="button" aria-pressed={use2D} onClick={() => onUse2D(true)}>2D</button>
          <button type="button" aria-pressed={!use2D} onClick={() => onUse2D(false)}>3D</button>
        </>}
        {!reducedMotion && !farView && <button type="button" aria-pressed={follow} onClick={() => onFollow(!follow)}>Follow</button>}
        {!farView && <button type="button" disabled={!orbitReady} onClick={onFitOrbit}>Fit orbit</button>}
        {isLagrangeTarget(farTarget) && (['L1', 'L2', 'both'] as const).map((point) => <button key={point} type="button"
          aria-pressed={farTarget.kind === 'point' && farTarget.point === point}
          onClick={() => onFarTarget({ kind: 'point', point })}>{point === 'both' ? 'Both' : point}</button>)}
        {inertialView && (['inner', 'outer', 'heliosphere'] as DeepPreset[]).map((preset) => <button key={preset} type="button"
          aria-pressed={farTarget?.kind === 'preset' && farTarget.preset === preset}
          onClick={() => onFarTarget({ kind: 'preset', preset })}>{preset === 'inner' ? 'Inner planets' : preset === 'outer' ? 'Outer planets' : 'Heliosphere'}</button>)}
        {farView && <button type="button" onClick={onGoHome}>Earth</button>}
      </div>
      {inertialView && <PlanetPicker farTarget={farTarget} onFarTarget={onFarTarget}/>}
      </div>
      <div className="map-controls">
        <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => viewer()?.camera.zoomIn(1_500_000)}><ZoomIn size={17}/></button>
        <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => viewer()?.camera.zoomOut(1_500_000)}><ZoomOut size={17}/></button>
        <button type="button" title="Reset view" aria-label="Reset view" onClick={() => viewer()?.camera.setView({ destination: homeView() })}><LocateFixed size={16}/></button>
        <button type="button" className="find-satellite" disabled={farTarget ? farTarget.kind !== 'spacecraft' && farTarget.kind !== 'deep' : autoInertial || !hasPosition} onClick={() => {
          if (!farTarget) return onFindSatellite()
          onFindSpacecraft()
        }}>{farTarget ? 'Find spacecraft' : 'Find satellite'}</button>
      </div>
    </div>
    <div className="map-footer" data-legend-open={legendOpen}>
      <button type="button" className="map-controls legend-toggle" aria-expanded={legendOpen} aria-controls="map-legend"
        aria-label={legendOpen ? 'Hide legend' : 'Show legend'} title={legendOpen ? 'Hide legend' : 'Show legend'}
        onClick={() => setLegendOpen((open) => !open)}><Info size={16} aria-hidden="true"/></button>
      <div id="map-legend" className="map-legend" role="group" aria-label="Orbit legend">
        <span><i className="legend-dot" aria-hidden="true"/> Satellite</span>
        {showCatalogueDots && !farView && <span><i className="legend-dot" aria-hidden="true" style={{ background: catalogueDotColor, boxShadow: 'none', width: 5, height: 5 }}/> Catalogue</span>}
        <span><i className="legend-line legend-past" aria-hidden="true" style={{ color: orbitColors.past }}/> Past</span>
        <span><i className="legend-line" aria-hidden="true" style={{ color: orbitColors.upcoming }}/> Upcoming</span>
        {(!farView || farTarget?.kind === 'spacecraft' || farTarget?.kind === 'deep') && <span><i className="legend-arrow" aria-hidden="true"/> Direction of travel</span>}
        {inertialView && showPlanetOrbits && <span><i className="legend-line" aria-hidden="true" style={{ color: '#9aa7b5' }}/> Planet orbit</span>}
        {isLagrangeTarget(farTarget) && showHalos && <span><i className="legend-line legend-past" aria-hidden="true" style={{ color: '#b5bfcb' }}/> Simulated halo</span>}
        {showObserver&&!farView&&<span><img className="legend-station" src={stationPinImage(stationColors.active)} alt="" aria-hidden="true"/> Ground station</span>}
        {!farView && <button className={`ground-track-toggle ${showGroundTrack?'active':''}`} aria-pressed={showGroundTrack} onClick={() => onShowGroundTrack(!showGroundTrack)}>
          <i className="ground-line" style={{ background: `linear-gradient(90deg, ${orbitColors.past}, ${orbitColors.upcoming})` }}/> Ground track
        </button>}
      </div>
      <div className="map-status">
        <StatusMessage message={visibilityMessage}/>
        <div className="map-imagery-status">
          <StatusMessage message={mapError || (mapLoading ? 'Loading map imagery…' : undefined)} error={Boolean(mapError)}/>
          {mapError && <button type="button" className="filter" onClick={onRetryMap}>Retry map imagery</button>}
        </div>
        <StatusMessage message={orbitMessage} error={Boolean(orbitError)}/>
      </div>
      {/* Latitude and longitude only mean something on Earth; far views show a distance scale there instead. */}
      {farView ? <ScaleBar globe={globe}/> : <div className="coordinates">{position ? `${Math.abs(position.latitude).toFixed(2)}° ${position.latitude >= 0?'N':'S'}  /  ${Math.abs(position.longitude).toFixed(2)}° ${position.longitude >= 0?'E':'W'}` : ''}</div>}
    </div>
  </>
}
