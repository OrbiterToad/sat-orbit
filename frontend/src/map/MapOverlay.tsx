import { formatLatLon } from '../format'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { CatalogueGlyph, type CatalogueIconKind } from '../catalogue/CatalogueIcon'
import { ChevronDown, Compass, Crosshair, Home, Info, Layers, MapPin, ZoomIn, ZoomOut } from 'lucide-react'
import { orbitColors } from '../orbitPath'
import { isLagrangeTarget, type FarTarget } from '../lagrange'
import { FlyTo } from './FlyToDialog'
import type { DeepPreset } from '../deepSpace'
import type { Position } from '../api'
import { StatusMessage } from '../SpacecraftInfo'
import { homeView, type Globe } from './useGlobe'
import type { Viewer } from 'cesium'
import { stationColors, stationPinImage } from './stationMarkers'
import { catalogueDotColor } from './catalogueDots'
import { planetName } from '../far/planetBodies'
import { siteById } from '../far/surfaceSites'
import { MapContextMenu, type ContextActions } from './MapContextMenu'
import { useMarkerPassThrough } from './useMarkerPassThrough'
import { ScaleBar } from './ScaleBar'
import { zoomDistance } from './zoomDistance'
import { FlyAlongButtons, FlyAlongCaption } from '../far/FlyAlongControls'
import type { FlyAlongView } from '../far/useFlyAlong'
import { PlaceStop } from '../places/PlaceStop'
import type { PlacesView } from '../places/usePlaces'
import { useSnugWidth } from './useSnugWidth'

/** Short name of the current view for the phone "View" menu button. */
function viewName(farTarget: FarTarget | null, farView: boolean, use2D: boolean) {
  if (!farTarget) return farView ? 'Sun-centred' : use2D ? 'Earth · 2D' : 'Earth · 3D'
  switch (farTarget.kind) {
    case 'planet': return planetName(farTarget.planet)
    case 'preset': return farTarget.preset === 'inner' ? 'Inner planets' : farTarget.preset === 'outer' ? 'Outer planets' : 'Heliosphere'
    case 'point': return farTarget.point === 'both' ? 'L1 + L2' : farTarget.point
    case 'site': return siteById(farTarget.site) ? planetName(siteById(farTarget.site)!.body) : 'Landing site'
    default: return isLagrangeTarget(farTarget) ? 'L1 / L2' : 'Deep space'
  }
}

export type MapOverlayProps = {
  context: ContextActions
  globe: Globe
  markerRef: RefObject<HTMLDivElement>
  /** Rovers and landers get their own marker icon. */
  markerKind: CatalogueIconKind
  markerLabel: string
  /** Clicking the selected object's marker or label opens its details. */
  onMarkerClick: () => void
  pickingStationLocation: boolean
  farTarget: FarTarget | null
  onFarTarget: (target: FarTarget) => void
  /** The Sun-centred view is showing. */
  inertialView: boolean
  /** Any far-space view is showing. */
  farView: boolean
  autoInertial: boolean
  flyAlong: FlyAlongView
  places: PlacesView
  /** The map shows the picked place, rather than still loading it. */
  placeReached: boolean
  use2D: boolean
  onUse2D: (value: boolean) => void
  reducedMotion: boolean
  follow: boolean
  onFollow: (value: boolean) => void
  /** Lets go of the satellite until the next pick, without changing the saved Follow setting. */
  onPauseFollow: () => void
  orbitReady: boolean
  onFitOrbit: () => void
  hasPosition: boolean
  /** Stops picking an observer location on the map. */
  onCancelPicking: () => void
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
  /** Why the marker is out of sight, to follow its name: "is off-screen." */
  visibilityMessage: string
  onRetryMap: () => void
  /** The far view or fly-along that was asked for couldn't be downloaded. */
  viewLoadFailed: boolean
  orbitError: string
  position: Position | null
}

/** Zoom by a third of the camera's height (or its distance from a far object), so a press does as much near Earth as far out. */
function zoom(viewer: Viewer | null | undefined, direction: 'in' | 'out') {
  if (!viewer) return
  const height = zoomDistance(viewer.camera)
  const amount = Math.max(1000, height * (direction === 'in' ? 0.3 : 0.45))
  if (direction === 'in') viewer.camera.zoomIn(amount)
  else viewer.camera.zoomOut(amount)
}

/** Everything drawn over the globe once it is running: the spacecraft marker, map toolbar, legend and map status. */
export function MapOverlay(props: MapOverlayProps) {
  const {
    globe, markerRef, markerKind, markerLabel, onMarkerClick, pickingStationLocation, onCancelPicking, farTarget, onFarTarget, inertialView, farView, autoInertial,
    use2D, onUse2D, reducedMotion, follow, onFollow, onPauseFollow, orbitReady, onFitOrbit, hasPosition, onFindSatellite, onFindSpacecraft, onGoHome,
    showPlanetOrbits, showHalos, showCatalogueDots, showObserver, showGroundTrack, onShowGroundTrack, visibilityMessage, onRetryMap, viewLoadFailed,
    orbitError, position, flyAlong, places, placeReached,
  } = props
  const { mapError } = globe
  useMarkerPassThrough(globe, onMarkerClick)
  const craftShown = !farView || farTarget?.kind === 'spacecraft' || farTarget?.kind === 'deep'
  // The fly-along view hides the craft's own path.
  const trackShown = craftShown && !flyAlong.look
  const markerShown = craftShown || farTarget?.kind === 'site'
  const viewer = () => globe.viewerRef.current
  /** Back to the starting view of whatever is showing: Earth, or the far target. */
  const resetView = () => {
    // Also ends a fly-along.
    if (farTarget) return onFindSpacecraft()
    if (farView) return onGoHome()
    onPauseFollow()
    viewer()?.camera.setView({ destination: homeView() })
  }
  // Phones fold the view buttons and Fly to into one menu; wide screens show them in a row.
  const [viewMenuOpen, setViewMenuOpen] = useState(false)
  const [legendOpen, setLegendOpen] = useState(false)
  const legend = useRef<HTMLDivElement>(null)
  useSnugWidth(legend)
  useEffect(() => {
    if (!viewMenuOpen) return
    const close = (event: PointerEvent) => {
      if (!(event.target as Element | null)?.closest('.map-toolbar')) setViewMenuOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      // Fly to is a window of its own, which Escape closes first.
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return
      event.preventDefault()
      setViewMenuOpen(false)
      document.querySelector<HTMLElement>('.map-view-toggle')?.focus()
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [viewMenuOpen])
  return <>
    {!pickingStationLocation && <MapContextMenu {...props}/>}
    <div key={markerLabel} ref={markerRef} className="spacecraft-marker" hidden aria-hidden="true">
      <span className="spacecraft-marker-icon"><CatalogueGlyph kind={markerKind} size={14}/></span>
      <span className="spacecraft-marker-label">{markerLabel}</span>
    </div>
    {pickingStationLocation&&<div className="map-center-target" aria-hidden="true"><Crosshair size={22}/></div>}
    <FlyAlongCaption view={flyAlong}/>
    {pickingStationLocation&&<div className="map-pick-hint"><MapPin size={15}/> {window.matchMedia('(pointer: coarse)').matches ? 'Tap the map to set the location' : 'Click the map or press Enter to pick its centre'}
      <button type="button" onClick={onCancelPicking}>Cancel</button></div>}
    <div className="map-toolbar" data-far={farView} role="group" aria-label="Map controls">
      <button type="button" className="map-controls map-view-toggle" aria-expanded={viewMenuOpen} aria-controls="map-view-menu"
        onClick={() => setViewMenuOpen((open) => !open)}>
        <Layers size={15} aria-hidden="true"/><span className="sr-only">View: </span>{viewName(farTarget, farView, use2D)}<ChevronDown size={15} aria-hidden="true"/>
      </button>
      <div className="map-view-menu" id="map-view-menu" data-open={viewMenuOpen}
        onClick={(event) => { if ((event.target as HTMLElement).closest('button')) setViewMenuOpen(false) }}
        onChange={() => setViewMenuOpen(false)}>
      <div className="map-view-row">
      <div className="map-controls map-view-controls">
        {/* 2D only exists near Earth, so far views leave the 2D/3D switch out. */}
        {!farView && <>
          <button type="button" aria-pressed={use2D} onClick={() => onUse2D(true)}>2D</button>
          <button type="button" aria-pressed={!use2D} onClick={() => onUse2D(false)}>3D</button>
        </>}
        {isLagrangeTarget(farTarget) && (['L1', 'L2', 'both'] as const).map((point) => <button key={point} type="button"
          aria-pressed={farTarget.kind === 'point' && farTarget.point === point}
          onClick={() => onFarTarget({ kind: 'point', point })}>{point === 'both' ? 'Both' : point}</button>)}
        {inertialView && (['inner', 'outer', 'heliosphere'] as DeepPreset[]).map((preset) => <button key={preset} type="button"
          aria-pressed={farTarget?.kind === 'preset' && farTarget.preset === preset}
          onClick={() => onFarTarget({ kind: 'preset', preset })}>{preset === 'inner' ? 'Inner planets' : preset === 'outer' ? 'Outer planets' : 'Heliosphere'}</button>)}
        {farView && <button type="button" onClick={onGoHome}>Earth</button>}
      </div>
      {/* Set apart from 2D/3D, so a lit Follow doesn't read as part of the view choice. */}
      {!farView && <div className="map-controls map-view-controls">
        {!reducedMotion && <button type="button" aria-pressed={follow} onClick={() => onFollow(!follow)}>Follow</button>}
        <button type="button" disabled={!orbitReady} onClick={onFitOrbit}>Fit orbit</button>
      </div>}
      </div>
      <FlyAlongButtons view={flyAlong}/>
      <FlyTo farTarget={farTarget} onFarTarget={onFarTarget} onGoHome={onGoHome} farView={farView}/>
      </div>
      <div className="map-controls map-zoom-controls">
        <button type="button" aria-label="Zoom in" onClick={() => zoom(viewer(), 'in')}><ZoomIn size={17}/></button>
        <button type="button" aria-label="Zoom out" onClick={() => zoom(viewer(), 'out')}><ZoomOut size={17}/></button>
        <button type="button" aria-label="Reset view" onClick={resetView}><Home size={16}/></button>
        <button type="button" className="find-satellite" disabled={farTarget ? false : autoInertial || !hasPosition} onClick={() => {
          if (!farTarget) return onFindSatellite()
          onFindSpacecraft()
        }}><Crosshair size={16} aria-hidden="true" className="find-satellite-icon"/><span className="find-satellite-text">Find selected</span></button>
      </div>
    </div>
    <div className="map-footer" data-legend-open={legendOpen}>
      {placeReached && <PlaceStop places={places}/>}
      <div className="map-footer-buttons">
      <button type="button" className="map-controls places-button" aria-haspopup="dialog" onClick={places.show}><Compass size={16} aria-hidden="true"/>Places</button>
      <button type="button" className="map-controls legend-toggle" aria-expanded={legendOpen} aria-controls="map-legend"
        aria-label={legendOpen ? 'Hide legend' : 'Show legend'}
        onClick={() => setLegendOpen((open) => !open)}><Info size={16} aria-hidden="true"/></button>
      </div>
      <div id="map-legend" ref={legend} className="map-legend" role="group" aria-label="Orbit legend">
        {/* Planet, preset and point views have no selected craft, so its marker and track entries are left out. */}
        {markerShown && <span><i className="legend-dot" aria-hidden="true"/> Selected</span>}
        {showCatalogueDots && <span><i className="legend-dot" aria-hidden="true" style={{ background: catalogueDotColor, boxShadow: 'none', width: 5, height: 5 }}/> Catalogue</span>}
        {trackShown && <span><i className="legend-line legend-past" aria-hidden="true" style={{ color: orbitColors.past }}/> Past</span>}
        {trackShown && <span><i className="legend-line" aria-hidden="true" style={{ color: orbitColors.upcoming }}/> Upcoming</span>}
        {trackShown && <span><i className="legend-arrow" aria-hidden="true"/> Direction of travel</span>}
        {inertialView && showPlanetOrbits && <span><i className="legend-line" aria-hidden="true" style={{ color: '#9aa7b5' }}/> Planet orbit</span>}
        {isLagrangeTarget(farTarget) && showHalos && <span><i className="legend-line legend-past" aria-hidden="true" style={{ color: '#b5bfcb' }}/> Simulated halo</span>}
        {showObserver&&!farView&&<span><img className="legend-station" src={stationPinImage(stationColors.active)} alt="" aria-hidden="true"/> Ground station</span>}
        {!farView && <button className={`ground-track-toggle ${showGroundTrack?'active':''}`} aria-pressed={showGroundTrack} onClick={() => onShowGroundTrack(!showGroundTrack)}>
          <i className="ground-line" style={{ background: `linear-gradient(90deg, ${orbitColors.past}, ${orbitColors.upcoming})` }}/> Ground track
        </button>}
      </div>
      <div className="map-status">
        <StatusMessage message={visibilityMessage && `${markerLabel} ${visibilityMessage}`}/>
        {viewLoadFailed && <div className="map-imagery-status">
          <StatusMessage message="This view couldn't load." error/>
          <button type="button" className="filter" onClick={() => window.location.reload()}>Reload page</button>
        </div>}
        {/* Earth's basemap isn't drawn in far views, so its error note waits for the way back. */}
        {!farView && <div className="map-imagery-status">
          <StatusMessage message={mapError} error={Boolean(mapError)}/>
          {mapError && <button type="button" className="filter" onClick={onRetryMap}>Retry map imagery</button>}
        </div>}
        <StatusMessage message={orbitError} error={Boolean(orbitError)}/>
      </div>
      {/* Latitude and longitude only mean something on Earth; far views show a distance scale there instead. */}
      {farView ? <ScaleBar globe={globe}/> : <div className="coordinates">{position ? formatLatLon(position.latitude, position.longitude) : ''}</div>}
    </div>
  </>
}
