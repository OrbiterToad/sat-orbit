import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArcGisMapServerImageryProvider, BoundingSphere, Matrix3, buildModuleUrl, Cartesian2, Cartesian3, Cartographic, Color, Credit, Entity, ImageryLayer, IntersectionTests, Ion, Moon, Ray, SceneMode, SceneTransforms, ScreenSpaceEventHandler, ScreenSpaceEventType, SkyBox, Sun, TileMapServiceImageryProvider, UrlTemplateImageryProvider, Viewer } from 'cesium'
import { Activity, Crosshair, Database, Globe2, Images, Info, Layers3, LocateFixed, MapPin, Maximize2, Minimize2, Orbit, Pause, Play, Radio, Satellite, Settings2, SkipBack, SkipForward, Sparkles, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import { createDirectionArrow, createOrbitPath, interpolateOrbitPosition, orbitColors, trajectoryRequest, type OrbitSample, type OrbitTrack } from './orbitPath'
import { loadPreferences, savePreferences, simulationSpeeds, speedLabel } from './preferences'
import { UpcomingPasses, type PassPrediction } from './UpcomingPasses'
import { SatelliteCatalogue } from './SatelliteCatalogue'
import { readSatelliteLink, SatelliteShare, setSatelliteLinkParams } from './SatelliteShare'
import { SatelliteSwitcher } from './SatelliteSwitcher'
import { StartupStatus, type StartupStep } from './StartupStatus'
import { loadLastSelection, saveLastSelection, useServerWakeUp } from './startup'
import { featuredSatellites, missionCollections, orbitTagInfo, satelliteDisplayName, type OrbitTag, type Satellite as CatalogueSatellite } from './satelliteSearch'
import { formatLocalTime, SimulationTimePicker } from './SimulationTimePicker'
import { SatelliteImage, type ImageResult } from './SatelliteImage'
import {
  FarCamera, LagrangeScene, preloadEarthOrientation, rotatingToFixed, toSeries,
  type FarTarget, type HaloOrbit, type LagrangeClass, type LagrangeList, type LagrangePoints, type LagrangeTrajectory, type RotatingSeries,
} from './lagrange'
import { LagrangeDetails, LagrangeHeader, lagrangeLive } from './LagrangeDetails'
import { isDeepTarget, isLagrangeTarget } from './lagrange'
import {
  DeepSpaceScene, presetRanges, toHelioSeries,
  type DeepList, type DeepPreset, type DeepTrajectoryResponse, type HelioSeries, type PlanetOrbitsResponse, type PlanetsResponse,
} from './deepSpace'
import { DeepSpaceDetails, DeepSpaceHeader, deepLive } from './DeepSpaceDetails'
import { Walkthrough, walkthroughSeen } from './Walkthrough'

type Position = { satellite_id: number; name: string; category: string; timestamp: string; latitude: number; longitude: number; altitude_km: number; velocity_km_s: number; ecef_km: number[]; ground_ecef_km: number[]; tle_epoch: string; tle_age_hours: number; tle_stale: boolean; is_demo?: boolean; orbit_tags?: OrbitTag[]; orbital_parameters: { inclination_deg: number; eccentricity?: number; orbital_period_minutes: number; apogee_altitude_km: number; perigee_altitude_km: number; nodal_precession_deg_per_day?: number; ltan_hours?: number | null }; source: string }
type DiscosMetadata = { norad_id: number; name: string | null; cospar_id: string | null; object_class: string | null; mission: string | null; mass_kg: number | null; shape: string | null; dimensions_m: { width: number | null; height: number | null; depth: number | null; diameter: number | null; span: number | null }; first_epoch: string | null; launch_epoch: string | null; operators: string[]; active: boolean | null }
type MetadataResponse = { available: boolean; fetched_at: string; source: string; source_url: string; cache_stale?: boolean; metadata: DiscosMetadata | null }
type MissionSummaryResponse = { summary: string | null; source_url: string | null }
type CatalogueFreshness = {
  status: 'sample' | 'sample_fallback' | 'snapshot' | 'cached' | 'mixed' | 'synced'
  last_synced_at: string | null
  partial: boolean
}
type SatelliteImages = {
  spacecraft_photos: { available: boolean; results: ImageResult[]; message: string | null; sources: string[] }
  satellite_imagery: { direct_products: ImageResult[]; mission_fallback: ImageResult[]; message: string | null; fallback_message: string | null }
}
type GroundStation = { id: number; name: string; latitude: number; longitude: number; altitude_m: number; min_elevation_deg: number }
const API = import.meta.env.VITE_API_BASE_URL || '/api'

function formatSolarTime(hours: number) {
  const minutes = Math.round(hours * 60) % 1440
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
const motionQuery = '(prefers-reduced-motion: reduce)'
const catalogueStatusLabels: Record<CatalogueFreshness['status'], string> = {
  sample: 'Sample mode · Fixed SatNOGS elements',
  sample_fallback: 'CelesTrak unavailable · Showing fixed SatNOGS samples',
  snapshot: 'Cached CelesTrak snapshot',
  cached: 'Cached CelesTrak catalogue',
  mixed: 'CelesTrak catalogue includes cached groups',
  synced: 'CelesTrak catalogue refreshed',
}
const detailTabs = [
  { id: 'object', label: 'Selected object', Icon: Satellite },
  { id: 'images', label: 'Images', Icon: Images },
  { id: 'observation', label: 'Observation point', Icon: MapPin },
  { id: 'about', label: 'About', Icon: Info },
] as const
async function loadCartoKey() {
  let key = import.meta.env.VITE_CARTO_API_KEY?.trim()
  if (!key) {
    try {
      const response = await fetch(`${API}/map/config`)
      if (response.ok) {
        const config = await response.json() as { carto_api_key: string }
        key = config.carto_api_key.trim()
      }
    } catch {
      // The bundled tiles also work when the backend is offline.
    }
  }

  return key
}

function createCartoBasemap(style: 'light' | 'dark', key: string) {
  return new UrlTemplateImageryProvider({
    url: `https://basemaps.cartocdn.com/rastertiles/${style}_nolabels/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`,
    credit: new Credit('© OpenStreetMap contributors, © CARTO', true),
  })
}

const formatUtc = (value: string) => `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value))} UTC`
const formatDimensions = (dimensions: DiscosMetadata['dimensions_m']) => {
  const parts = [
    dimensions.width != null ? `W ${dimensions.width} m` : null,
    dimensions.height != null ? `H ${dimensions.height} m` : null,
    dimensions.depth != null ? `D ${dimensions.depth} m` : null,
    dimensions.diameter != null ? `Ø ${dimensions.diameter} m` : null,
    dimensions.span != null ? `Span ${dimensions.span} m` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Not supplied by ESA'
}

function StatusMessage({ message, className, error = false }: { message?: string; className?: string; error?: boolean }) {
  return <p className={['status-message', className, error && 'status-message-error'].filter(Boolean).join(' ')} role="status" aria-atomic="true">{message}</p>
}

function MissionSummary({ satelliteId, dataSource }: { satelliteId: number; dataSource: 'auto' | 'sample' | 'celestrak' }) {
  const [result, setResult] = useState<MissionSummaryResponse | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${API}/satellites/${satelliteId}/mission-summary?source=${dataSource}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Mission summary lookup failed')
        const data = await response.json() as MissionSummaryResponse
        if (!controller.signal.aborted) setResult(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true)
      })
    return () => controller.abort()
  }, [satelliteId, dataSource])

  return <section className="about-card mission-card">
    <h3>Mission summary</h3>
    {result?.summary && result.source_url ? <>
      <p>{result.summary}</p>
      <div className="metadata-credit">
        Excerpt from <a href={result.source_url} target="_blank" rel="noreferrer">Wikipedia</a> ·{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
      </div>
    </> : <StatusMessage
      message={unavailable ? 'Mission summary is temporarily unavailable.' :
        result ? 'No published mission summary was found for this satellite.' : 'Loading mission summary…'}
      error={unavailable}
    />}
  </section>
}

async function fetchImageResult<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Image lookup returned ${response.status}.`)
  return response.json() as Promise<T>
}

export default function App() {
  const [initialPreferences] = useState(loadPreferences)
  const [sharedSatellite] = useState(readSatelliteLink)
  const pendingSharedId = useRef(sharedSatellite?.id)
  const [lastSelection] = useState(loadLastSelection)
  const server = useServerWakeUp()
  const serverEpoch = server.epoch
  const [startupDismissed, setStartupDismissed] = useState(false)
  const [startupSlow, setStartupSlow] = useState(false)
  const preferredSource = useRef(initialPreferences.dataSource)
  const globeEl = useRef<HTMLDivElement>(null)
  const retryGlobeButton = useRef<HTMLButtonElement>(null)
  const restoreGlobeFocus = useRef(false)
  const imageRequestRef = useRef<AbortController | null>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const satelliteMarker = useRef<HTMLDivElement>(null)
  const refreshTrackingRef = useRef<(at: Date) => void>(() => {})
  const orbitTrackRef = useRef<OrbitTrack | null>(null)
  const animationAnchorRef = useRef({ time: Date.now(), wall: performance.now() })
  const playingRef = useRef(true)
  const speedRef = useRef(1)
  const positionRef = useRef<Position | null>(null)
  const stationMarkerRef = useRef<Entity | null>(null)
  const mapPickingRef = useRef(false)
  const basemapLayersRef = useRef<{ light: ImageryLayer; dark: ImageryLayer } | null>(null)
  const satelliteLayerRef = useRef<ImageryLayer | null>(null)
  const countryLabelsLayerRef = useRef<ImageryLayer | null>(null)
  const [position, setPosition] = useState<Position | null>(null)
  const [discosMetadata, setDiscosMetadata] = useState<MetadataResponse | null>(null)
  const [rawDiscosLoading, setDiscosLoading] = useState(true)
  const [rawDiscosError, setDiscosError] = useState('')
  const [satelliteImages, setSatelliteImages] = useState<SatelliteImages | null>(null)
  const [imagesLoading, setImagesLoading] = useState(false)
  const [imagesRequested, setImagesRequested] = useState(false)
  const [imagesError, setImagesError] = useState('')
  const [satellites, setSatellites] = useState<CatalogueSatellite[]>([])
  const [catalogueFreshness, setCatalogueFreshness] = useState<CatalogueFreshness | null>(null)
  const [rawCatalogLoading, setCatalogLoading] = useState(true)
  const [rawCatalogError, setCatalogError] = useState('')
  const [selectedId, setSelectedId] = useState(sharedSatellite?.id ?? initialPreferences.selectedId)
  const [dataSource, setDataSource] = useState(sharedSatellite?.source ?? initialPreferences.dataSource)
  const [favoriteIds, setFavoriteIds] = useState(initialPreferences.favoriteIds)
  const [recentIds, setRecentIds] = useState(initialPreferences.recentIds)
  const [catalogNotice, setCatalogNotice] = useState('')
  const [groundStations, setGroundStations] = useState<GroundStation[]>([])
  const [rawStationsLoading, setStationsLoading] = useState(true)
  const [rawStationsError, setStationsError] = useState('')
  const [stationActionError, setStationActionError] = useState('')
  const [activeGroundStation, setGroundStationId] = useState<number | ''>()
  const groundStationId = activeGroundStation ?? ''
  const [showStationForm, setShowStationForm] = useState(false)
  const [stationName, setStationName] = useState('')
  const [stationLatitude, setStationLatitude] = useState('')
  const [stationLongitude, setStationLongitude] = useState('')
  const [passWindow, setPassWindow] = useState<{
    start: number; end: number; passes: PassPrediction[]
  } | null>(null)
  const [passLoading, setPassLoading] = useState(false)
  const [passError, setPassError] = useState('')
  const [passRefresh, setPassRefresh] = useState(0)
  const [rawPositionError, setPositionError] = useState('')
  // Requests that fail while the server wakes up run again once it answers, so they read as still loading.
  const serverWaiting = server.state === 'checking' || server.state === 'waking'
  const catalogError = serverWaiting ? '' : rawCatalogError
  const catalogLoading = rawCatalogLoading || (serverWaiting && Boolean(rawCatalogError))
  const discosError = serverWaiting ? '' : rawDiscosError
  const discosLoading = rawDiscosLoading || (serverWaiting && Boolean(rawDiscosError))
  const stationsError = serverWaiting ? '' : rawStationsError
  const stationsLoading = rawStationsLoading || (serverWaiting && Boolean(rawStationsError))
  const positionError = serverWaiting ? '' : rawPositionError
  const [rawOrbitError, setOrbitError] = useState('')
  const orbitError = serverWaiting ? '' : rawOrbitError
  const [orbitTrack, setOrbitTrack] = useState<OrbitTrack | null>(null)
  const [follow, setFollow] = useState(initialPreferences.follow)
  const [showGroundTrack, setShowGroundTrack] = useState(initialPreferences.showGroundTrack)
  const showGroundTrackRef = useRef(showGroundTrack)
  const settingsDialog = useRef<HTMLDialogElement>(null)
  const mapPickButton = useRef<HTMLButtonElement>(null)
  const stationNameInput = useRef<HTMLInputElement>(null)
  const focusPickedStation = useRef(false)
  const [rightTab, setRightTab] = useState<(typeof detailTabs)[number]['id']>('object')
  const [globeOnly, setGlobeOnly] = useState(false)
  const [mobilePanel, setMobilePanel] = useState<'catalogue' | 'details' | null>(null)
  const [pickingStationLocation, setPickingStationLocation] = useState(false)
  const [showStars, setShowStars] = useState(initialPreferences.showStars)
  const [showSun, setShowSun] = useState(initialPreferences.showSun)
  const [showMoon, setShowMoon] = useState(initialPreferences.showMoon)
  const [showCountryLabels, setShowCountryLabels] = useState(initialPreferences.showCountryLabels)
  const showCountryLabelsRef = useRef(showCountryLabels)
  const [farTarget, setFarTarget] = useState<FarTarget | null>(null)
  const [farFlight, setFarFlight] = useState(0)
  const farTargetRef = useRef<FarTarget | null>(null)
  const farCameraRef = useRef<FarCamera | null>(null)
  const lagrangeSceneRef = useRef<LagrangeScene | null>(null)
  const [lagrangeList, setLagrangeList] = useState<LagrangeList | null>(null)
  const [lagrangeListError, setLagrangeListError] = useState('')
  const [lagrangeTrajectories, setLagrangeTrajectories] = useState<Map<number, { series: RotatingSeries; speeds: RotatingSeries; fetchedAt: string; window: string }>>(new Map())
  const [lagrangePoints, setLagrangePoints] = useState<Partial<Record<LagrangeClass, RotatingSeries>>>({})
  const [lagrangeWindowKey, setLagrangeWindowKey] = useState('')
  const [halos, setHalos] = useState<Partial<Record<LagrangeClass, HaloOrbit>>>({})
  const [lagrangeDataError, setLagrangeDataError] = useState('')
  const [showHalos, setShowHalos] = useState(initialPreferences.showHalos)
  const [showPlanetOrbits, setShowPlanetOrbits] = useState(initialPreferences.showPlanetOrbits)
  const deepSceneRef = useRef<DeepSpaceScene | null>(null)
  const frameKindRef = useRef<'rotating' | 'inertial'>('rotating')
  const autoInertialRef = useRef(false)
  const [autoInertial, setAutoInertial] = useState(false)
  const [deepWanted, setDeepWanted] = useState(false)
  const [deepList, setDeepList] = useState<DeepList | null>(null)
  const [deepListError, setDeepListError] = useState('')
  const [deepTrajectories, setDeepTrajectories] = useState<Map<number, { series: HelioSeries; fetchedAt: string; window: string }>>(new Map())
  const [deepPlanets, setDeepPlanets] = useState<Record<string, { name: string; series: HelioSeries }>>({})
  const [deepPlanetsWindow, setDeepPlanetsWindow] = useState('')
  const [planetOrbits, setPlanetOrbits] = useState<PlanetOrbitsResponse['orbits']>({})
  const [deepDataError, setDeepDataError] = useState('')
  farTargetRef.current = farTarget
  const [countryLabelsError, setCountryLabelsError] = useState('')
  const [countryLabelsReady, setCountryLabelsReady] = useState(false)
  const [darkBasemap, setDarkBasemap] = useState(initialPreferences.darkBasemap)
  const [showSatelliteImagery, setShowSatelliteImagery] = useState(initialPreferences.showSatelliteImagery)
  const [use2D, setUse2D] = useState(initialPreferences.use2D)
  const [globeAttempt, setGlobeAttempt] = useState(0)
  const [globeReady, setGlobeReady] = useState(false)
  const [globeError, setGlobeError] = useState('')
  const [walkthroughOpen, setWalkthroughOpen] = useState(() => !walkthroughSeen())
  const [satelliteVisibilityMessage, setSatelliteVisibilityMessage] = useState('')
  const [imageryError, setImageryError] = useState('')
  const [imageryReady, setImageryReady] = useState(false)
  const [basemapReady, setBasemapReady] = useState(false)
  const [basemapError, setBasemapError] = useState('')
  const [tilesLoading, setTilesLoading] = useState(false)
  const [simulationTime, setSimulationTime] = useState(() => sharedSatellite?.time ?? new Date())
  const [scrubberAnchor, setScrubberAnchor] = useState<number | null>(sharedSatellite?.time?.getTime() ?? null)
  const [wallClock, setWallClock] = useState(() => Date.now())
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia(motionQuery).matches)
  const [isPlaying, setIsPlaying] = useState(() => !reducedMotion && !sharedSatellite?.time)
  const [speed, setSpeed] = useState(initialPreferences.simulationSpeed)
  orbitTrackRef.current = orbitTrack
  showGroundTrackRef.current = showGroundTrack
  playingRef.current = isPlaying && !reducedMotion
  speedRef.current = speed
  positionRef.current = position

  useEffect(() => {
    animationAnchorRef.current = { time: simulationTime.getTime(), wall: performance.now() }
  }, [simulationTime, isPlaying, speed, reducedMotion])

  useEffect(() => {
    savePreferences({
      selectedId, favoriteIds, recentIds, dataSource: preferredSource.current, follow, showGroundTrack, showStars, showSun, showMoon,
      showCountryLabels, darkBasemap, showSatelliteImagery, use2D, showHalos, showPlanetOrbits, simulationSpeed: speed,
      groundStationId: activeGroundStation ?? initialPreferences.groundStationId,
    })
  }, [selectedId, favoriteIds, recentIds, dataSource, follow, showGroundTrack, showStars, showSun, showMoon,
    showCountryLabels, darkBasemap, showSatelliteImagery, use2D, showHalos, showPlanetOrbits, speed, activeGroundStation, initialPreferences])

  const selectSatellite = useCallback((id: number) => {
    const fromMobileCatalogue = window.matchMedia('(max-width: 879px)').matches &&
      document.activeElement?.closest('#satellite-catalogue')
    pendingSharedId.current = undefined
    setCatalogNotice('')
    setFarTarget(null)
    setSelectedId(id)
    setRecentIds((ids) => [id, ...ids.filter((knownId) => knownId !== id)].slice(0, 8))
    setMobilePanel(null)
    if (fromMobileCatalogue) requestAnimationFrame(() => globeEl.current?.focus({ preventScroll: true }))
  }, [])

  const toggleFavorite = useCallback((id: number) => {
    setFavoriteIds((saved) => saved.includes(id) ? saved.filter((item) => item !== id) : [...saved, id])
  }, [])

  useEffect(() => {
    if (mobilePanel) document.getElementById(`satellite-${mobilePanel}`)?.focus({ preventScroll: true })
  }, [mobilePanel])
  const timeBucket = Math.floor(simulationTime.getTime() / 10_000)
  const imageryDate = simulationTime.toISOString().slice(0, 10)
  const timeOffset = Math.round((simulationTime.getTime() - wallClock) / 1000)
  const viewingSimulatedTime = !isPlaying || speed !== 1 || Math.abs(timeOffset) > 3
  const simulationIsoTime = simulationTime.toISOString()
  const timeLinkParam = viewingSimulatedTime ? simulationIsoTime : null
  const localSimulationTime = formatLocalTime(simulationTime)

  useEffect(() => {
    const url = new URL(window.location.href)
    setSatelliteLinkParams(url, selectedId, dataSource, timeLinkParam)
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
  }, [selectedId, dataSource, timeLinkParam])

  const scrubberOffset = Math.round((simulationTime.getTime() - (scrubberAnchor ?? wallClock)) / 1000)
  const sliderOffset = Math.max(-1800, Math.min(1800, scrubberOffset))
  const markerPercent = ((sliderOffset + 1800) / 3600) * 100
  const selectedSatellite = satellites.find((satellite) => satellite.id === selectedId)
  const selectedPosition = position?.satellite_id === selectedId ? position : null
  const orbitalElements = selectedPosition ?? selectedSatellite
  const orbitalParameters = selectedPosition?.orbital_parameters
  const positionMessage = positionError || (selectedPosition ? '' : 'Calculating position…')
  const catalogueStatus = dataSource === 'sample' ? catalogueStatusLabels.sample :
    catalogLoading ? 'Loading CelesTrak catalogue…' :
      catalogError && satellites.length === 0 ? 'CelesTrak catalogue unavailable' :
        catalogueFreshness ? catalogueStatusLabels[catalogueFreshness.status] : 'CelesTrak sync time unavailable'
  const lastCatalogueSync = dataSource !== 'sample' ? catalogueFreshness?.last_synced_at : null
  const orbitKey = `${selectedId}:${dataSource}`
  const orbitMessage = orbitError || (orbitTrack?.key !== orbitKey && !positionError ? 'Calculating orbital path…' : '')
  // Name the satellite before the catalogue or its position arrives.
  const selectedName = selectedSatellite ? satelliteDisplayName(selectedSatellite) : featuredSatellites.get(selectedId)?.name ??
    selectedPosition?.name ?? (lastSelection?.id === selectedId ? lastSelection.name : `NORAD ${selectedId}`)
  const startupSteps: Record<'catalogue' | 'position' | 'orbit', StartupStep> = {
    catalogue: catalogLoading ? 'loading' : catalogError && satellites.length === 0 ? 'failed' : 'done',
    position: selectedPosition ? 'done' : positionError ? 'failed' : 'loading',
    orbit: orbitTrack?.key === orbitKey ? 'done' : orbitError ? 'failed' : selectedPosition ? 'loading' : 'waiting',
  }
  const startupComplete = Object.values(startupSteps).every((step) => step === 'done')
  const [startupFinished, setStartupFinished] = useState(false)
  if (startupComplete && !startupFinished) setStartupFinished(true)
  const startupFailed = server.state === 'unreachable' || Object.values(startupSteps).includes('failed')
  const showStartup = !startupFinished && !startupDismissed && !farTarget &&
    (startupSlow || startupFailed || server.state === 'waking')

  useEffect(() => {
    const id = window.setTimeout(() => setStartupSlow(true), 2000)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    if (!selectedPosition) return
    saveLastSelection({
      id: selectedId, source: dataSource,
      name: selectedSatellite ? satelliteDisplayName(selectedSatellite) : featuredSatellites.get(selectedId)?.name ?? selectedPosition.name,
      periodMinutes: selectedPosition.orbital_parameters.orbital_period_minutes, category: selectedPosition.category,
    })
  }, [selectedId, dataSource, selectedSatellite, selectedPosition])
  const usingSatelliteImagery = showSatelliteImagery && imageryReady
  const imageryProblem = (showSatelliteImagery ? imageryError : '') || (usingSatelliteImagery ? '' : basemapError)
  const mapError = imageryProblem || (showCountryLabels ? countryLabelsError : '')
  const mapLoading = !imageryProblem && (tilesLoading || (showSatelliteImagery ? !imageryReady : !basemapReady))
  const currentAnimationTimestamp = useCallback(() => {
    const anchor = animationAnchorRef.current
    const elapsed = playingRef.current ? performance.now() - anchor.wall : 0
    return anchor.time + elapsed * speedRef.current
  }, [])
  const currentAnimationTime = () => new Date(currentAnimationTimestamp())
  const satellitePositionAt = useCallback((result: Cartesian3) => {
    const track = orbitTrackRef.current
    const interpolated = track?.key === orbitKey ? interpolateOrbitPosition(track, currentAnimationTimestamp(), result) : null
    if (interpolated) return interpolated
    const position = positionRef.current
    if (position?.satellite_id !== selectedId) return null
    const [x, y, z] = position.ecef_km
    return Cartesian3.fromElements(x * 1000, y * 1000, z * 1000, result)
  }, [currentAnimationTimestamp, orbitKey, selectedId])


  useEffect(() => {
    const preference = window.matchMedia(motionQuery)
    const update = () => {
      setReducedMotion(preference.matches)
      if (preference.matches) setIsPlaying(false)
    }
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (showStationForm && focusPickedStation.current && stationNameInput.current) {
      stationNameInput.current.focus()
      focusPickedStation.current = false
    }
  }, [showStationForm, pickingStationLocation])

  const pickStation = (screenPoint: Cartesian2, keyboard = false) => {
    const viewer = viewerRef.current
    if (!viewer || !mapPickingRef.current) return
    const point = viewer.camera.pickEllipsoid(screenPoint, viewer.scene.globe.ellipsoid)
    if (!point) return
    const location = Cartographic.fromCartesian(point)
    setStationLatitude((location.latitude * 180 / Math.PI).toFixed(5))
    setStationLongitude((location.longitude * 180 / Math.PI).toFixed(5))
    setStationName((name) => name || 'Map observation point')
    focusPickedStation.current = keyboard
    setShowStationForm(true)
    mapPickingRef.current = false
    setPickingStationLocation(false)
  }

  useEffect(() => {
    const container = globeEl.current
    if (!container || globeError) return
    Ion.defaultAccessToken = ''
    let viewer: Viewer
    try {
      viewer = new Viewer(container, {
        animation: false, timeline: false, baseLayerPicker: false, geocoder: false,
        homeButton: false, sceneModePicker: false, navigationHelpButton: false,
        fullscreenButton: false, infoBox: false, selectionIndicator: false,
        skyBox: false, skyAtmosphere: false, baseLayer: false, showRenderLoopErrors: false,
      })
    } catch {
      container.replaceChildren()
      setGlobeReady(false)
      setGlobeError('The globe could not start. WebGL may be unavailable in this browser.')
      setGlobeOnly(false)
      return
    }

    const failGlobe = (message: string) => {
      viewer.useDefaultRenderLoop = false
      mapPickingRef.current = false
      setPickingStationLocation(false)
      setGlobeReady(false)
      setGlobeError(message)
      setGlobeOnly(false)
    }
    const onContextLost = () => failGlobe('The globe lost its WebGL connection.')
    const canvas = viewer.scene.canvas
    canvas.addEventListener('webglcontextlost', onContextLost)
    const stopWatchingRender = viewer.scene.renderError.addEventListener(() => failGlobe('The globe stopped rendering.'))

    const basemaps = loadCartoKey().then(async (key) => {
      if (key) {
        return { light: createCartoBasemap('light', key), dark: createCartoBasemap('dark', key), darkBrightness: 1 }
      }
      const provider = await TileMapServiceImageryProvider.fromUrl(buildModuleUrl('Assets/Textures/NaturalEarthII'), {
        credit: new Credit('Natural Earth', true),
      })
      return { light: provider, dark: provider, darkBrightness: 0.5 }
    })
    const light = ImageryLayer.fromProviderAsync(basemaps.then((layers) => layers.light))
    const dark: ImageryLayer = ImageryLayer.fromProviderAsync(basemaps.then((layers) => {
      if (!dark.isDestroyed()) dark.brightness = layers.darkBrightness
      return layers.dark
    }), { show: false })
    viewer.imageryLayers.add(light)
    viewer.imageryLayers.add(dark)
    basemapLayersRef.current = { light, dark }
    viewer.scene.backgroundColor = Color.fromCssColorString('#070b12')
    viewer.scene.globe.baseColor = Color.fromCssColorString('#111b29')
    viewer.scene.globe.showGroundAtmosphere = false
    viewer.scene.globe.enableLighting = true
    viewer.scene.skyBox = new SkyBox({ sources: {
      positiveX: new URL('./assets/skybox/px.webp', import.meta.url).href,
      negativeX: new URL('./assets/skybox/mx.webp', import.meta.url).href,
      positiveY: new URL('./assets/skybox/py.webp', import.meta.url).href,
      negativeY: new URL('./assets/skybox/my.webp', import.meta.url).href,
      positiveZ: new URL('./assets/skybox/pz.webp', import.meta.url).href,
      negativeZ: new URL('./assets/skybox/mz.webp', import.meta.url).href,
    } })
    viewer.scene.sun = new Sun()
    viewer.scene.moon = new Moon()
    viewer.camera.setView({ destination: Cartesian3.fromDegrees(18, 22, 23_000_000) })
    // Keep L1/L2 (~1.5 million km) and Voyager (~170 AU, ~2.6e13 m) inside the view frustum.
    viewer.camera.frustum.far = 5e14
    preloadEarthOrientation(viewer.scene)
    lagrangeSceneRef.current = new LagrangeScene(viewer.scene)
    deepSceneRef.current = new DeepSpaceScene(viewer.scene)
    farCameraRef.current = new FarCamera(viewer.camera)
    if (use2D) viewer.scene.morphTo2D(0)
    const clickHandler = new ScreenSpaceEventHandler(viewer.scene.canvas)
    clickHandler.setInputAction((event: ScreenSpaceEventHandler.PositionedEvent) => {
      if (farTargetRef.current && !mapPickingRef.current) {
        const picked: unknown = viewer.scene.pick(event.position)
        const pickedId = (picked as { id?: { lagrangeId?: number; deepId?: number } } | undefined)?.id
        if (typeof pickedId?.lagrangeId === 'number') setFarTarget({ kind: 'spacecraft', id: pickedId.lagrangeId })
        if (typeof pickedId?.deepId === 'number') setFarTarget({ kind: 'deep', id: pickedId.deepId })
        return
      }
      pickStation(event.position)
    }, ScreenSpaceEventType.LEFT_CLICK)
    viewerRef.current = viewer
    setGlobeReady(true)
    let cancelled = false
    let tileLoadingDelay: number | undefined
    const stopWatchingTiles = viewer.scene.globe.tileLoadProgressEvent.addEventListener((pending: number) => {
      if (pending === 0) {
        window.clearTimeout(tileLoadingDelay)
        tileLoadingDelay = undefined
        setTilesLoading(false)
      } else if (tileLoadingDelay === undefined) {
        tileLoadingDelay = window.setTimeout(() => setTilesLoading(true), 300)
      }
    })
    const removeErrorListeners: (() => void)[] = []
    void basemaps.then((layers) => {
      if (cancelled) return
      setBasemapReady(true)
      for (const provider of new Set([layers.light, layers.dark])) {
        removeErrorListeners.push(provider.errorEvent.addEventListener(() => setBasemapError('Some basemap tiles could not load.')))
      }
    }, () => { if (!cancelled) setBasemapError('Basemap imagery is unavailable.') })
    ArcGisMapServerImageryProvider.fromUrl('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer').then((provider) => {
      if (cancelled) return
      removeErrorListeners.push(provider.errorEvent.addEventListener(() => setImageryError('Some satellite imagery tiles could not load.')))
      const layer = new ImageryLayer(provider, { show: false })
      viewer.imageryLayers.add(layer)
      satelliteLayerRef.current = layer
      setImageryReady(true)
    }).catch(() => { if (!cancelled) setImageryError('Satellite imagery is currently unavailable.') })
    ArcGisMapServerImageryProvider.fromUrl('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer', { enablePickFeatures: false }).then((provider) => {
      if (cancelled) return
      removeErrorListeners.push(provider.errorEvent.addEventListener(() => setCountryLabelsError('Some country label tiles could not load.')))
      countryLabelsLayerRef.current = viewer.imageryLayers.addImageryProvider(provider)
      countryLabelsLayerRef.current.show = showCountryLabelsRef.current
      setCountryLabelsReady(true)
      viewer.scene.requestRender()
    }).catch(() => { if (!cancelled) setCountryLabelsError('Country labels are currently unavailable.') })
    return () => {
      cancelled = true
      window.clearTimeout(tileLoadingDelay)
      stopWatchingTiles()
      stopWatchingRender()
      canvas.removeEventListener('webglcontextlost', onContextLost)
      for (const remove of removeErrorListeners) remove()
      clickHandler.destroy()
      lagrangeSceneRef.current?.destroy()
      lagrangeSceneRef.current = null
      deepSceneRef.current?.destroy()
      deepSceneRef.current = null
      farCameraRef.current = null
      viewer.destroy()
      viewerRef.current = null
      stationMarkerRef.current = null
      basemapLayersRef.current = null
      satelliteLayerRef.current = null
      countryLabelsLayerRef.current = null
    }
  }, [globeAttempt, globeError])

  useEffect(() => {
    const scene = viewerRef.current?.scene
    if (!scene) return
    if (scene.skyBox) scene.skyBox.show = showStars
    if (scene.sun) scene.sun.show = showSun
    if (scene.moon) scene.moon.show = showMoon
    scene.requestRender()
  }, [showStars, showSun, showMoon, globeAttempt])

  useEffect(() => {
    if (!restoreGlobeFocus.current) return
    const target = globeReady ? globeEl.current : retryGlobeButton.current
    if (target) {
      target.focus({ preventScroll: true })
      restoreGlobeFocus.current = false
    }
  }, [globeReady, globeError, globeAttempt])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    const layer = satelliteLayerRef.current
    const satelliteImageryVisible = Boolean(layer && showSatelliteImagery)
    if (layer) layer.show = satelliteImageryVisible
    const basemap = basemapLayersRef.current
    if (basemap) {
      basemap.light.show = !satelliteImageryVisible && !darkBasemap
      basemap.dark.show = !satelliteImageryVisible && darkBasemap
    }
    if (showCountryLabels && countryLabelsLayerRef.current) viewer.imageryLayers.raiseToTop(countryLabelsLayerRef.current)
  }, [darkBasemap, showSatelliteImagery, showCountryLabels, imageryReady, globeAttempt])

  useEffect(() => {
    const scene = viewerRef.current?.scene
    if (!scene) return
    if (scene.mode === SceneMode.MORPHING) scene.completeMorph()
    if (use2D && scene.mode !== SceneMode.SCENE2D) scene.morphTo2D(reducedMotion ? 0 : 1.2)
    if (!use2D && scene.mode !== SceneMode.SCENE3D) scene.morphTo3D(reducedMotion ? 0 : 1.2)
  }, [use2D, reducedMotion, globeAttempt])

  useEffect(() => {
    showCountryLabelsRef.current = showCountryLabels
    const viewer = viewerRef.current
    const layer = countryLabelsLayerRef.current
    if (!viewer || !layer) return
    layer.show = showCountryLabels
    if (showCountryLabels) viewer.imageryLayers.raiseToTop(layer)
    viewer.scene.requestRender()
  }, [showCountryLabels])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    if (stationMarkerRef.current) viewer.entities.remove(stationMarkerRef.current)
    stationMarkerRef.current = null
    const station = groundStations.find((item) => item.id === groundStationId)
    if (!station || farTarget) return
    stationMarkerRef.current = viewer.entities.add({ name: station.name, position: Cartesian3.fromDegrees(station.longitude, station.latitude, station.altitude_m), point: { pixelSize: 8, color: Color.fromCssColorString('#6fe0d0'), outlineColor: Color.fromCssColorString('#071018'), outlineWidth: 2 }, label: { text: station.name, font: '500 14px DM Sans, sans-serif', fillColor: Color.fromCssColorString('#b8eee7'), outlineColor: Color.fromCssColorString('#071018'), outlineWidth: 3, style: 2, pixelOffset: new Cartesian3(0, -18, 0) } })
  }, [groundStationId, groundStations, globeAttempt, farTarget])

  useEffect(() => {
    let alive = true
    setStationsLoading(true)
    setStationsError('')
    fetch(`${API}/groundstations`).then(async (response) => {
      if (!response.ok) throw new Error(`Ground station API returned ${response.status}`)
      return await response.json() as GroundStation[]
    }).then((stations) => {
      if (alive) {
        setGroundStations(stations)
        const savedStation = initialPreferences.groundStationId
        const availableStation = stations.find((station) => station.id === savedStation)
        setGroundStationId(savedStation === '' ? '' : availableStation?.id ?? stations[0]?.id)
      }
    }).catch(() => { if (alive) setStationsError('Observer locations are unavailable.') })
      .finally(() => { if (alive) setStationsLoading(false) })
    return () => { alive = false }
  }, [initialPreferences.groundStationId, serverEpoch])

  useEffect(() => {
    let alive = true
    setDiscosLoading(true)
    setDiscosError('')
    setDiscosMetadata(null)
    fetch(`${API}/satellites/${selectedId}/metadata`).then(async (response) => {
      if (!response.ok) throw new Error(response.status === 503 ? 'DISCOSweb is not configured or is temporarily unavailable.' : 'ESA metadata is temporarily unavailable.')
      return await response.json() as MetadataResponse
    }).then((data) => { if (alive) setDiscosMetadata(data) }).catch((e) => { if (alive) setDiscosError(e instanceof Error ? e.message : 'Unable to load ESA metadata.') }).finally(() => { if (alive) setDiscosLoading(false) })
    return () => { alive = false }
  }, [selectedId, serverEpoch])

  useEffect(() => {
    setImagesRequested(false)
    setSatelliteImages(null)
    setImagesLoading(false)
    setImagesError('')
    return () => imageRequestRef.current?.abort()
  }, [selectedId, dataSource])

  useEffect(() => {
    setPassWindow(null)
    setPassError('')
    if (groundStationId === '') {
      setPassLoading(false)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    const loadPasses = async () => {
      setPassLoading(true)
      try {
        const at = encodeURIComponent(simulationTime.toISOString())
        const response = await fetch(`${API}/satellites/${selectedId}/passes?groundstation_id=${groundStationId}&at=${at}&hours=24&source=${dataSource}`, { signal })
        if (!response.ok) throw new Error(`Pass prediction returned ${response.status}`)
        const data = await response.json() as { start_time: string; hours: number; passes: PassPrediction[] }
        const start = Date.parse(data.start_time)
        if (!signal.aborted) setPassWindow({ start, end: start + data.hours * 3_600_000, passes: data.passes })
      } catch {
        if (!signal.aborted) setPassError('Pass predictions are unavailable. Refresh predictions to try again.')
      } finally {
        if (!signal.aborted) setPassLoading(false)
      }
    }
    void loadPasses()
    return () => controller.abort()
  }, [selectedId, groundStationId, passRefresh, dataSource])

  useEffect(() => {
    const at = simulationTime.getTime()
    if (passWindow && !passLoading && (at < passWindow.start || at >= passWindow.end)) {
      setPassWindow(null)
      setPassRefresh((value) => value + 1)
    }
  }, [simulationTime, passWindow, passLoading])

  const saveGroundStation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStationActionError('')
    try {
      const response = await fetch(`${API}/groundstations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: stationName, latitude: Number(stationLatitude), longitude: Number(stationLongitude), altitude_m: 0, min_elevation_deg: 10 }) })
      if (!response.ok) throw new Error(`Could not save station (${response.status})`)
      const station: GroundStation = await response.json()
      setGroundStations((items) => [...items, station].sort((a,b)=>a.name.localeCompare(b.name)))
      setGroundStationId(station.id); setStationName(''); setStationLatitude(''); setStationLongitude(''); setShowStationForm(false)
    } catch (e) { setStationActionError(e instanceof Error ? e.message : 'Unable to save ground station.') }
  }

  const deleteGroundStation = async (stationId: number) => {
    setStationActionError('')
    try {
      const response = await fetch(`${API}/groundstations/${stationId}`, { method: 'DELETE' })
      if (!response.ok) throw new Error(`Could not delete ground station (${response.status})`)
      const remaining = groundStations.filter((station) => station.id !== stationId)
      setGroundStations(remaining)
      if (groundStationId === stationId) setGroundStationId(remaining[0]?.id ?? '')
    } catch (e) { setStationActionError(e instanceof Error ? e.message : 'Unable to delete ground station.') }
  }

  const loadImages = () => {
    imageRequestRef.current?.abort()
    const controller = new AbortController()
    imageRequestRef.current = controller
    const { signal } = controller
    setImagesRequested(true)
    setImagesLoading(true)
    setImagesError('')
    setSatelliteImages(null)
    const at = encodeURIComponent(`${imageryDate}T23:59:59Z`)
    void fetchImageResult<SatelliteImages>(`${API}/satellites/${selectedId}/images?source=${dataSource}&at=${at}`, signal)
      .then((result) => { if (!signal.aborted) setSatelliteImages(result) })
      .catch(() => { if (!signal.aborted) setImagesError('Image sources are unavailable. Reload images to try again.') })
      .finally(() => { if (!signal.aborted) setImagesLoading(false) })
  }

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now()
      setWallClock(now)
      if (isPlaying) setSimulationTime((current) => new Date(current.getTime() + speed * 1000))
    }, 1000)
    return () => clearInterval(id)
  }, [isPlaying, speed])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setCatalogLoading(true)
    setCatalogError('')
    setSatellites([])
    setCatalogueFreshness(null)
    const loadCatalog = async () => {
      try {
        const response = await fetch(`${API}/satellites?source=${dataSource}&include_freshness=true`, { signal })
        if (!response.ok) throw new Error(`Satellite catalogue returned ${response.status}`)
        const payload: CatalogueSatellite[] | { satellites: CatalogueSatellite[]; freshness: CatalogueFreshness } = await response.json()
        const data = Array.isArray(payload) ? payload : payload.satellites
        if (!signal.aborted) {
          setSatellites(data)
          setCatalogueFreshness(Array.isArray(payload) ? null : payload.freshness)
          setCatalogError('')
          const linkedId = pendingSharedId.current
          if (linkedId !== undefined) {
            if (!data.some((item) => item.id === linkedId)) {
              setCatalogNotice(`Satellite NORAD ${linkedId} from the shared link is unavailable in this catalogue.`)
            }
            pendingSharedId.current = undefined
          }
          setSelectedId((id) => data.length && !data.some((item) => item.id === id) ? data[0].id : id)
        }
      } catch {
        if (!signal.aborted) setCatalogError('Satellite catalogue is unavailable.')
      } finally {
        if (!signal.aborted) setCatalogLoading(false)
      }
    }
    loadCatalog()
    const id = window.setInterval(loadCatalog, 60 * 60 * 1000)
    return () => { controller.abort(); clearInterval(id) }
  }, [dataSource, serverEpoch])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || orbitTrack?.key !== orbitKey) return
    const { scene } = viewer
    const path = createOrbitPath(orbitTrack)
    const direction = createDirectionArrow(scene, orbitTrack)
    path.setTime(currentAnimationTimestamp())
    path.ground.show = showGroundTrackRef.current
    scene.primitives.add(path.orbit)
    scene.primitives.add(path.ground)
    scene.primitives.add(direction.collection)
    const updatePath = scene.preRender.addEventListener(() => {
      const time = currentAnimationTimestamp()
      // Earth-only layers stay hidden while the camera is out in the Sun–Earth frame.
      const far = Boolean(farTargetRef.current) || Boolean(farCameraRef.current?.engaged)
      path.setTime(time)
      path.orbit.show = !far
      path.ground.show = showGroundTrackRef.current && !far
      direction.collection.show = !far
      if (!far) direction.update(time)
    })
    return () => {
      updatePath()
      if (!viewer.isDestroyed()) {
        scene.primitives.remove(path.orbit)
        scene.primitives.remove(path.ground)
        scene.primitives.remove(direction.collection)
      }
    }
  }, [orbitTrack, orbitKey, currentAnimationTimestamp, globeAttempt])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setPosition(null)
    setPositionError('')
    setOrbitError('')
    setOrbitTrack(null)

    let latestAt: Date
    let positionRequestedAt: Date | undefined
    let orbitRequestedAt: Date | undefined
    let positionPending = false
    let orbitPending = false
    // The last session's orbit period lets the path load alongside the first position.
    let orbitDetails: { period: number; category: string } | undefined =
      lastSelection?.id === selectedId && lastSelection.source === dataSource && lastSelection.periodMinutes && lastSelection.category
        ? { period: lastSelection.periodMinutes, category: lastSelection.category } : undefined
    let orbitWindow: { start: number; end: number } | undefined

    const refresh = (at: Date) => {
      if (signal.aborted) return
      latestAt = at
      if (!positionPending && positionRequestedAt?.getTime() !== at.getTime()) {
        void updatePosition(at)
      }
      const time = at.getTime()
      const needsOrbit = !orbitWindow || time < orbitWindow.start || time > orbitWindow.end
      if (orbitDetails && needsOrbit && !orbitPending && orbitRequestedAt?.getTime() !== time) {
        void updateOrbit(at, orbitDetails)
      }
    }

    const updatePosition = async (at: Date) => {
      positionRequestedAt = at
      positionPending = true
      try {
        const response = await fetch(`${API}/satellites/${selectedId}/position?at=${encodeURIComponent(at.toISOString())}&source=${dataSource}`, { signal })
        if (!response.ok) throw new Error(`Position API returned ${response.status}`)
        const data: Position = await response.json()
        if (signal.aborted) return
        orbitDetails = { period: data.orbital_parameters.orbital_period_minutes, category: data.category }
        setPosition(data)
        setPositionError('')
      } catch {
        if (!signal.aborted) setPositionError('Satellite position is unavailable.')
      } finally {
        positionPending = false
        refresh(latestAt)
      }
    }

    const updateOrbit = async (at: Date, { period, category }: NonNullable<typeof orbitDetails>) => {
      orbitRequestedAt = at
      orbitPending = true
      try {
        const query = trajectoryRequest(at, period, category)
        query.set('source', dataSource)
        const response = await fetch(`${API}/satellites/${selectedId}/orbit?${query}`, { signal })
        if (!response.ok) throw new Error('Orbit request failed.')
        const data = await response.json() as { positions: OrbitSample[] }
        if (signal.aborted) return
        const times = data.positions.map((sample) => Date.parse(sample.timestamp))
        if (times.length < 2 || times.some((time, index) => !Number.isFinite(time) || (index > 0 && time <= times[index - 1]))) {
          throw new Error('Orbit response did not contain a valid path.')
        }
        const requestedTime = at.getTime()
        const history = Math.max(0, requestedTime - times[0])
        const ahead = Math.max(0, times[times.length - 1] - requestedTime)
        // Recenter while the displayed track still covers the current time.
        orbitWindow = {
          start: requestedTime - history / 2,
          end: requestedTime + Math.min(history * 0.75, ahead / 4),
        }
        setOrbitTrack({ key: orbitKey, samples: data.positions, times })
        setOrbitError('')
      } catch {
        if (!signal.aborted) setOrbitError('Orbital path is unavailable.')
      } finally {
        orbitPending = false
        refresh(latestAt)
      }
    }

    refreshTrackingRef.current = refresh
    return () => controller.abort()
  }, [selectedId, dataSource, orbitKey, lastSelection, serverEpoch])

  useEffect(() => {
    refreshTrackingRef.current(simulationTime)
  }, [selectedId, dataSource, timeBucket, serverEpoch])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || reducedMotion || !follow || !position || position.satellite_id !== selectedId) return
    if (farTarget || farCameraRef.current?.engaged) return
    const { camera } = viewer
    const destination = Cartesian3.fromArray(position.ecef_km.map((km) => km * 2400))
    camera.flyTo({ destination, duration: speed === 1 ? 1.3 : 0.8 })
    return () => { if (!viewer.isDestroyed()) camera.cancelFlight() }
  }, [follow, position, selectedId, speed, reducedMotion, globeAttempt, farTarget])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !reducedMotion) return
    const controls = viewer.scene.screenSpaceCameraController
    const { inertiaSpin, inertiaTranslate, inertiaZoom } = controls
    controls.inertiaSpin = controls.inertiaTranslate = controls.inertiaZoom = 0
    return () => {
      if (!viewer.isDestroyed()) Object.assign(controls, { inertiaSpin, inertiaTranslate, inertiaZoom })
    }
  }, [reducedMotion, globeAttempt])

  useEffect(() => {
    setSatelliteVisibilityMessage('')
    const viewer = viewerRef.current
    if (!viewer) return
    const { scene, camera } = viewer
    const point = new Cartesian3()
    const windowPoint = new Cartesian2()
    const sightline = new Ray()
    let lastCheck = -Infinity
    let lastMessage = ''
    return scene.postRender.addEventListener(() => {
      let message = ''
      let projected: Cartesian2 | undefined
      const far = Boolean(farTargetRef.current) || Boolean(farCameraRef.current?.engaged)
      const target = farTargetRef.current
      // Far spacecraft get the same satellite icon and label as Earth satellites.
      const satellite = !far ? satellitePositionAt(point)
        : target?.kind === 'spacecraft' ? lagrangeSceneRef.current?.selectedWorldPosition(currentAnimationTimestamp(), point) ?? null
          : target?.kind === 'deep' ? deepSceneRef.current?.selectedWorldPosition(currentAnimationTimestamp(), point) ?? null : null
      if (satellite && scene.mode !== SceneMode.MORPHING) {
        const farMarker = far
        projected = SceneTransforms.worldToWindowCoordinates(scene, satellite, windowPoint)
        const { clientWidth, clientHeight } = scene.canvas
        const outsideCanvas = !projected || projected.x < 0 || projected.y < 0 ||
          projected.x > clientWidth || projected.y > clientHeight
        if (outsideCanvas) message = 'Selected satellite is off-screen.'
        if (scene.mode === SceneMode.SCENE3D) {
          Cartesian3.clone(camera.positionWC, sightline.origin)
          Cartesian3.subtract(satellite, sightline.origin, sightline.direction)
          const distance = Cartesian3.magnitude(sightline.direction)
          if (distance > 0) {
            Cartesian3.divideByScalar(sightline.direction, distance, sightline.direction)
            if (Cartesian3.dot(sightline.direction, camera.directionWC) <= 0) message = 'Selected satellite is off-screen.'
            const earth = IntersectionTests.rayEllipsoid(sightline, scene.globe.ellipsoid)
            if (earth && earth.start < distance && earth.stop > 0 && !farMarker) message = 'Selected satellite is behind Earth.'
          }
        }
      }
      const marker = satelliteMarker.current
      if (marker) {
        marker.hidden = !projected || Boolean(message)
        if (projected && !message) {
          marker.style.transform = `translate(${projected.x}px, ${projected.y}px)`
        }
      }
      const now = performance.now()
      if (now - lastCheck < 150) return
      lastCheck = now
      if (message !== lastMessage) {
        lastMessage = message
        setSatelliteVisibilityMessage(message)
      }
    })
  }, [satellitePositionAt, globeAttempt, globeError])

  useEffect(() => {
    let alive = true
    let timer: number | undefined
    const load = async () => {
      try {
        const response = await fetch(`${API}/lagrange/spacecraft`)
        if (!response.ok) throw new Error(`Lagrange list returned ${response.status}`)
        const data = await response.json() as LagrangeList
        if (!alive) return
        setLagrangeList(data)
        setLagrangeListError('')
        if (data.status !== 'ready') timer = window.setTimeout(load, 20_000)
      } catch {
        if (!alive) return
        setLagrangeListError('The L1/L2 spacecraft list is unavailable.')
        timer = window.setTimeout(load, 60_000)
      }
    }
    void load()
    return () => { alive = false; window.clearTimeout(timer) }
  }, [serverEpoch])

  // Horizons data comes in 30-day blocks; the backend serves ±60 days around each block.
  const lagrangeBlock = Math.floor(simulationTime.getTime() / (30 * 86_400_000))
  const lagrangeSpacecraftIds = lagrangeList?.spacecraft.map((item) => item.id).join(',') ?? ''
  useEffect(() => {
    if (!isLagrangeTarget(farTarget) || !lagrangeList) return
    const controller = new AbortController()
    const { signal } = controller
    const at = new Date((lagrangeBlock + 0.5) * 30 * 86_400_000).toISOString()
    const windowKey = String(lagrangeBlock)
    const getJson = async <T,>(url: string) => {
      const response = await fetch(url, { signal })
      if (!response.ok) throw new Error(String(response.status))
      return await response.json() as T
    }
    const load = async () => {
      setLagrangeDataError('')
      try {
        if (lagrangeWindowKey !== windowKey) {
          const points = await getJson<LagrangePoints>(`${API}/lagrange/points?at=${at}`)
          if (signal.aborted) return
          setLagrangePoints({ L1: toSeries(points.points.L1.times, points.points.L1.rotating_km), L2: toSeries(points.points.L2.times, points.points.L2.rotating_km) })
          setLagrangeWindowKey(windowKey)
        }
        for (const libration of [1, 2] as const) {
          if (halos[`L${libration}`]) continue
          const halo = await getJson<HaloOrbit>(`${API}/lagrange/halo?libr=${libration}`).catch(() => null)
          if (signal.aborted) return
          if (halo) setHalos((current) => ({ ...current, [halo.libration_point]: halo }))
        }
        // Only the selected spacecraft is drawn, so only its trajectory is needed.
        const ids = farTarget.kind === 'spacecraft' ? [farTarget.id] : []
        for (const id of ids) {
          if (lagrangeTrajectories.get(id)?.window === windowKey) continue
          try {
            const trajectory = await getJson<LagrangeTrajectory>(`${API}/lagrange/spacecraft/${id}/trajectory?at=${at}`)
            if (signal.aborted) return
            setLagrangeTrajectories((current) => new Map(current).set(id, {
              series: toSeries(trajectory.times, trajectory.rotating_km),
              speeds: toSeries(trajectory.times, trajectory.speed_km_s.map((value) => [value])),
              fetchedAt: trajectory.fetched_at,
              window: windowKey,
            }))
          } catch (error) {
            if (signal.aborted) return
            if (error instanceof Error && error.message === '503') throw error
          }
        }
      } catch {
        if (!signal.aborted) setLagrangeDataError('JPL Horizons data is temporarily unavailable.')
      }
    }
    void load()
    return () => controller.abort()
    // Trajectories, points and halos are read as a cache; only a new target, list or block triggers loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLagrangeTarget(farTarget), farTarget?.kind === 'spacecraft' ? farTarget.id : null, lagrangeSpacecraftIds, lagrangeBlock])

  useEffect(() => {
    lagrangeSceneRef.current?.setData({
      list: lagrangeList?.spacecraft ?? [],
      trajectories: new Map([...lagrangeTrajectories].map(([id, value]) => [id, value.series])),
      points: lagrangePoints,
      halos,
      selectedId: farTarget?.kind === 'spacecraft' ? farTarget.id : null,
      showHalos,
    })
  }, [lagrangeList, lagrangeTrajectories, lagrangePoints, halos, farTarget, showHalos, globeAttempt, globeReady])

  // Deep-space data: the registry list, planets (120-day blocks, ±1 year served), full planet orbits and trajectories.
  useEffect(() => {
    let alive = true
    let timer: number | undefined
    const load = async () => {
      try {
        const response = await fetch(`${API}/deep-space/spacecraft`)
        if (!response.ok) throw new Error(String(response.status))
        const data = await response.json() as DeepList
        if (!alive) return
        setDeepList(data)
        setDeepListError('')
        if (data.status !== 'ready') timer = window.setTimeout(load, 20_000)
      } catch {
        if (!alive) return
        setDeepListError('The deep-space spacecraft list is unavailable.')
        timer = window.setTimeout(load, 60_000)
      }
    }
    void load()
    return () => { alive = false; window.clearTimeout(timer) }
  }, [serverEpoch])

  const deepActive = deepWanted || isDeepTarget(farTarget)
  const deepBlock = Math.floor(simulationTime.getTime() / (120 * 86_400_000))
  const deepSpacecraftIds = deepList?.spacecraft.map((item) => item.id).join(',') ?? ''
  const deepSelectedId = farTarget?.kind === 'deep' ? farTarget.id : null
  useEffect(() => {
    if (!deepActive) return
    const controller = new AbortController()
    const { signal } = controller
    const at = new Date((deepBlock + 0.5) * 120 * 86_400_000).toISOString()
    const windowKey = String(deepBlock)
    const getJson = async <T,>(url: string) => {
      const response = await fetch(url, { signal })
      if (!response.ok) throw new Error(String(response.status))
      return await response.json() as T
    }
    const load = async () => {
      setDeepDataError('')
      try {
        if (deepPlanetsWindow !== windowKey) {
          const data = await getJson<PlanetsResponse>(`${API}/deep-space/planets?at=${at}`)
          if (signal.aborted) return
          setDeepPlanets(Object.fromEntries(Object.entries(data.planets).map(([key, planet]) => [key, { name: planet.name, series: toHelioSeries(planet) }])))
          setDeepPlanetsWindow(windowKey)
        }
        if (!Object.keys(planetOrbits).length) {
          const data = await getJson<PlanetOrbitsResponse>(`${API}/deep-space/planets/orbits`)
          if (signal.aborted) return
          setPlanetOrbits(data.orbits)
        }
        const ids = deepSelectedId === null ? [] : [deepSelectedId]
        for (const id of ids) {
          if (deepTrajectories.get(id)?.window === windowKey) continue
          try {
            const trajectory = await getJson<DeepTrajectoryResponse>(`${API}/deep-space/spacecraft/${id}/trajectory?at=${at}`)
            if (signal.aborted) return
            setDeepTrajectories((current) => new Map(current).set(id, { series: toHelioSeries(trajectory), fetchedAt: trajectory.fetched_at, window: windowKey }))
          } catch (error) {
            if (signal.aborted) return
            if (error instanceof Error && error.message === '503') throw error
          }
        }
      } catch {
        if (!signal.aborted) setDeepDataError('JPL Horizons data is temporarily unavailable.')
      }
    }
    void load()
    return () => controller.abort()
    // The loaded data is read as a cache; only activation, the selection, the list or the block trigger loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepActive, deepSelectedId, deepSpacecraftIds, deepBlock])

  useEffect(() => {
    deepSceneRef.current?.setData({
      list: deepList?.spacecraft ?? [],
      trajectories: new Map([...deepTrajectories].map(([id, value]) => [id, value.series])),
      planets: deepPlanets,
      orbits: planetOrbits,
      selectedId: deepSelectedId,
      showPlanetOrbits,
    })
  }, [deepList, deepTrajectories, deepPlanets, planetOrbits, deepSelectedId, showPlanetOrbits, globeAttempt, globeReady])

  // One loop drives both far scenes and the far camera, and switches to the Sun-centred frame when zooming far out.
  useEffect(() => {
    const viewer = viewerRef.current
    const lagrangeScene = lagrangeSceneRef.current
    const deepScene = deepSceneRef.current
    const farCamera = farCameraRef.current
    if (!viewer || !lagrangeScene || !deepScene || !farCamera) return
    const rotation = new Matrix3()
    return viewer.scene.preRender.addEventListener(() => {
      const target = farTargetRef.current
      const time = currentAnimationTimestamp()
      const distance = Cartesian3.magnitude(viewer.camera.positionWC)
      if (!target && !farCamera.engaged && viewer.scene.mode === SceneMode.SCENE3D && distance > 3e9) {
        setDeepWanted(true)
        const frame = deepScene.frameAt(time)
        const earth = deepScene.earthAt(time)
        if (frame && earth) {
          farCamera.attach(earth, frame)
          frameKindRef.current = 'inertial'
          autoInertialRef.current = true
          setAutoInertial(true)
        }
      }
      if (autoInertialRef.current && (target || !farCamera.engaged || (distance < 2e9 && !farCamera.flying))) {
        if (!target && farCamera.engaged) farCamera.release()
        autoInertialRef.current = false
        setAutoInertial(false)
      }
      const engagedOnly = !target && farCamera.engaged
      const lagrangeMode = isLagrangeTarget(target) || (engagedOnly && frameKindRef.current === 'rotating')
      const deepMode = isDeepTarget(target) || autoInertialRef.current || (engagedOnly && frameKindRef.current === 'inertial')
      lagrangeScene.show = lagrangeMode
      deepScene.show = deepMode
      if (lagrangeMode) {
        lagrangeScene.update(time)
        rotatingToFixed(time, rotation)
        farCamera.update({ rotation, origin: Cartesian3.ZERO }, () => isLagrangeTarget(target) ? lagrangeScene.positionOf(target, time) : [0, 0, 0])
      } else if (deepMode) {
        deepScene.update(time, distance)
        const frame = deepScene.frameAt(time)
        if (frame) farCamera.update(frame, () => target?.kind === 'deep' ? deepScene.positionOf(target.id, time)
          : target?.kind === 'preset' ? [0, 0, 0] : deepScene.earthAt(time))
      }
    })
  }, [currentAnimationTimestamp, globeAttempt, globeReady])

  const startedFlight = useRef('')
  const previousFarTarget = useRef<FarTarget | null>(null)
  const deepTargetReady = farTarget?.kind === 'deep' ? deepTrajectories.has(farTarget.id) : true
  const deepFrameReady = Boolean(deepPlanets.earth)
  useEffect(() => {
    const viewer = viewerRef.current
    const lagrangeScene = lagrangeSceneRef.current
    const deepScene = deepSceneRef.current
    const farCamera = farCameraRef.current
    if (!viewer || !lagrangeScene || !deepScene || !farCamera) return
    const previous = previousFarTarget.current
    const duration = reducedMotion ? 0 : 3600
    const now = currentAnimationTimestamp()
    const key = farTarget ? `${JSON.stringify(farTarget)}:${farFlight}` : ''
    if (farTarget && key === startedFlight.current) return
    if (isLagrangeTarget(farTarget)) {
      const rotation = rotatingToFixed(now, new Matrix3())
      setUse2D(false)
      const range = farTarget.kind === 'spacecraft' ? 1.4e9 : farTarget.point === 'both' ? 5.2e9 : 3e9
      frameKindRef.current = 'rotating'
      farCamera.flyTo(() => lagrangeScene.positionOf(farTarget, currentAnimationTimestamp()), range, { rotation, origin: Cartesian3.ZERO }, duration)
      startedFlight.current = key
    } else if (isDeepTarget(farTarget)) {
      setUse2D(false)
      const frame = deepScene.frameAt(now)
      if (!frame || !deepTargetReady) return
      const position = farTarget.kind === 'deep' ? deepScene.positionOf(farTarget.id, now) : [0, 0, 0]
      const range = farTarget.kind === 'preset' ? presetRanges[farTarget.preset]
        : Math.min(2e14, Math.max(2e10, 0.35 * Math.hypot(...(position ?? [0, 0, 0])) * 1000))
      frameKindRef.current = 'inertial'
      farCamera.flyTo(() => farTarget.kind === 'deep' ? deepScene.positionOf(farTarget.id, currentAnimationTimestamp()) : [0, 0, 0],
        range, { rotation: frame.rotation.clone(), origin: frame.origin.clone() }, duration)
      startedFlight.current = key
    } else if (previous && farCamera.engaged) {
      startedFlight.current = ''
      if (frameKindRef.current === 'rotating') {
        farCamera.flyHome({ rotation: rotatingToFixed(now, new Matrix3()), origin: Cartesian3.ZERO }, duration)
      } else {
        const frame = deepScene.frameAt(now)
        if (frame) farCamera.flyHome({ rotation: frame.rotation.clone(), origin: frame.origin.clone() }, duration)
        else farCamera.release()
      }
    }
    previousFarTarget.current = farTarget
    viewer.scene.requestRender()
  }, [farTarget, farFlight, reducedMotion, currentAnimationTimestamp, globeReady, deepTargetReady, deepFrameReady])

  const deepSpacecraft = farTarget?.kind === 'deep' ? deepList?.spacecraft.find((item) => item.id === farTarget.id) ?? null : null
  const deepTrajectory = deepSpacecraft ? deepTrajectories.get(deepSpacecraft.id) : undefined
  const deepLiveValues = deepSpacecraft ? deepLive(deepTrajectory?.series, deepPlanets.earth?.series, simulationTime.getTime()) : null
  const deepMessage = deepDataError || (deepSpacecraft && deepTrajectory && !deepLiveValues ? 'This time is outside the loaded Horizons window.' : '')
  const inertialView = isDeepTarget(farTarget) || autoInertial
  const farView = Boolean(farTarget) || autoInertial
  const goHome = () => {
    if (farTarget) return setFarTarget(null)
    const deepScene = deepSceneRef.current
    const frame = deepScene?.frameAt(currentAnimationTimestamp())
    autoInertialRef.current = false
    setAutoInertial(false)
    if (frame) farCameraRef.current?.flyHome({ rotation: frame.rotation.clone(), origin: frame.origin.clone() }, reducedMotion ? 0 : 3600)
    else farCameraRef.current?.release()
  }

  const farSpacecraft = farTarget?.kind === 'spacecraft' ? lagrangeList?.spacecraft.find((item) => item.id === farTarget.id) ?? null : null
  const farTrajectory = farSpacecraft ? lagrangeTrajectories.get(farSpacecraft.id) : undefined
  const farLive = farSpacecraft ? lagrangeLive(farTrajectory?.series, farTrajectory?.speeds, lagrangePoints, simulationTime.getTime()) : null
  const farTrajectoryMessage = lagrangeDataError || (farSpacecraft && farTrajectory && !farLive ? 'This time is outside the loaded Horizons window.' : '')

  const findSatellite = () => {
    const viewer = viewerRef.current
    if (!viewer || !selectedPosition) return
    const { scene, camera } = viewer
    if (scene.mode === SceneMode.MORPHING) scene.completeMorph()
    const point = satellitePositionAt(new Cartesian3())
    if (!point) return
    let destination = Cartesian3.multiplyByScalar(point, 2.4, new Cartesian3())
    if (scene.mode === SceneMode.SCENE2D) {
      const ellipsoid = scene.globe.ellipsoid
      const location = ellipsoid.cartesianToCartographic(point)
      if (!location) return
      destination = Cartesian3.fromRadians(location.longitude, location.latitude, 8_000_000, ellipsoid)
    }
    camera.flyTo({ destination, duration: reducedMotion ? 0 : 0.75 })
  }

  const retryGlobe = () => {
    restoreGlobeFocus.current = true
    mapPickingRef.current = false
    setPickingStationLocation(false)
    setGlobeReady(false)
    setGlobeError('')
    setBasemapReady(false)
    setBasemapError('')
    setImageryReady(false)
    setImageryError('')
    setCountryLabelsReady(false)
    setCountryLabelsError('')
    setTilesLoading(false)
    setGlobeAttempt((attempt) => attempt + 1)
  }

  const fitOrbit = () => {
    const viewer = viewerRef.current
    if (!viewer || orbitTrack?.key !== orbitKey) return
    const positions = orbitTrack.samples.map(({ ecef_km: [x, y, z] }) =>
      new Cartesian3(x * 1000, y * 1000, z * 1000),
    )
    const path = BoundingSphere.fromPoints(positions)
    const earth = new BoundingSphere(Cartesian3.ZERO, viewer.scene.globe.ellipsoid.maximumRadius)
    setFollow(false)
    const bounds = BoundingSphere.union(earth, path)
    bounds.radius *= 1.2
    viewer.camera.flyToBoundingSphere(bounds, { duration: 0 })
  }

  const handleTabKeys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (index + detailTabs.length - 1) % detailTabs.length; break
      case 'ArrowRight': next = (index + 1) % detailTabs.length; break
      case 'Home': next = 0; break
      case 'End': next = detailTabs.length - 1; break
      default: return
    }
    event.preventDefault()
    setRightTab(detailTabs[next].id)
    document.getElementById(`tab-${detailTabs[next].id}`)?.focus()
  }

  const handleMapKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return
    const viewer = viewerRef.current
    if (!viewer) return
    const { camera, scene } = viewer
    const flat = scene.mode === SceneMode.SCENE2D
    const distance = Math.max(1_000, camera.positionCartographic.height * 0.12)
    switch (event.key) {
      case 'ArrowLeft': flat ? camera.moveLeft(distance) : camera.rotateLeft(0.08); break
      case 'ArrowRight': flat ? camera.moveRight(distance) : camera.rotateRight(0.08); break
      case 'ArrowUp': flat ? camera.moveUp(distance) : camera.rotateUp(0.08); break
      case 'ArrowDown': flat ? camera.moveDown(distance) : camera.rotateDown(0.08); break
      case '+': case '=': camera.zoomIn(distance); break
      case '-': camera.zoomOut(distance); break
      case 'Escape':
        if (!mapPickingRef.current) return
        mapPickingRef.current = false
        setPickingStationLocation(false)
        mapPickButton.current?.focus()
        event.preventDefault()
        return
      case 'Enter':
        if (!mapPickingRef.current) return
        pickStation(new Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2), true)
        event.preventDefault()
        return
      default: return
    }
    event.preventDefault()
    setFollow(false)
    scene.requestRender()
  }

  const viewer = () => viewerRef.current
  return <main className={`app-shell ${globeOnly ? 'globe-only' : ''}`}>
    <div className="skip-links">
      <a href={globeReady ? '#orbit-map' : '#globe-status'}>Skip to orbit map</a>
      <a href="#information-tabs" onClick={(event) => {
        if (window.matchMedia('(max-width: 879px)').matches) {
          event.preventDefault()
          setGlobeOnly(false)
          setMobilePanel('details')
          requestAnimationFrame(() => document.getElementById('information-tabs')?.focus())
        } else if (globeOnly) {
          event.preventDefault()
          setGlobeOnly(false)
          requestAnimationFrame(() => document.getElementById('information-tabs')?.focus())
        }
      }}>Skip to information panels</a>
      <a href="#simulation-controls">Skip to simulation controls</a>
    </div>
    <header className="topbar">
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
          onSelect={(id) => { selectSatellite(id); setRightTab('object') }}/>
        <button type="button" className="icon-button globe-view-button" aria-label="Globe view" disabled={!globeReady}
          aria-pressed={globeOnly} aria-controls="satellite-catalogue satellite-details"
          title={globeOnly ? 'Restore catalogue and details' : 'Hide catalogue and details'}
          onClick={() => setGlobeOnly((value) => !value)}>
          {globeOnly ? <Minimize2 size={17} aria-hidden="true"/> : <Maximize2 size={17} aria-hidden="true"/>}
        </button>
        <button className="icon-button" aria-label="Settings" aria-haspopup="dialog" onClick={() => settingsDialog.current?.showModal()}><Settings2 size={17}/></button>
      </div>
    </header>
    <section className="workspace">
      <aside id="satellite-catalogue" aria-label="Satellite catalogue" tabIndex={-1}
        className={`sidebar left-panel ${mobilePanel === 'catalogue' ? 'mobile-panel-open' : ''}`}>
        <SatelliteCatalogue satellites={satellites} loading={catalogLoading} error={catalogError} notice={catalogNotice}
          selectedId={selectedId} favoriteIds={favoriteIds}
          lagrange={lagrangeList} lagrangeError={lagrangeListError} farTarget={farTarget}
          deep={deepList} deepError={deepListError}
          onSelectFar={(target) => { setFarTarget(target); setRightTab('object'); setMobilePanel(null) }} onSelect={selectSatellite} onFavorite={toggleFavorite}/>
      </aside>
      <div className="globe-wrap"><div ref={globeEl} className="globe" id="orbit-map" role="region" tabIndex={globeReady ? 0 : -1} aria-label="Orbit map" aria-describedby="map-keyboard-help" onKeyDown={handleMapKeys}/>
        <p className="sr-only" id="map-keyboard-help">Use the arrow keys to move the map and plus or minus to zoom. When picking a location, press Enter to select the map center.</p><div className="globe-vignette"/>
        {!globeReady && <div className="globe-status" id="globe-status" tabIndex={-1}>
          <StatusMessage message={globeError || 'Starting the globe…'} error={Boolean(globeError)}/>
          {globeError && <button ref={retryGlobeButton} type="button" className="filter" onClick={retryGlobe}>Retry globe</button>}
        </div>}
        {showStartup && <StartupStatus server={server.state} startedAt={server.startedAt} name={selectedName}
          catalogue={startupSteps.catalogue} position={startupSteps.position} orbit={startupSteps.orbit}
          onRetry={server.retry} onDismiss={() => setStartupDismissed(true)}/>}
        {globeReady && <>
          <div ref={satelliteMarker} className="spacecraft-marker" hidden aria-hidden="true">
            <span className="spacecraft-marker-icon"><Satellite size={14}/></span>
            <span className="spacecraft-marker-label">{deepSpacecraft?.name ?? farSpacecraft?.name ?? selectedName}</span>
          </div>
          {pickingStationLocation&&<div className="map-center-target" aria-hidden="true"><Crosshair size={22}/></div>}
          {isLagrangeTarget(farTarget) && <div className="frame-label" role="status">Sun–Earth rotating view <span>Turns with the Sun–Earth line · the Sun lies beyond L1</span></div>}
          {inertialView && <div className="frame-label" role="status">Sun-centred view <span>Fixed to the stars · real distances, markers enlarged</span></div>}
          {pickingStationLocation&&<div className="map-pick-hint"><MapPin size={15}/> Click the map or press Enter to pick its center</div>}
          <div className="map-toolbar" role="group" aria-label="Map controls">
            <div className="map-controls map-view-controls">
              <button type="button" aria-pressed={use2D} disabled={farView} onClick={() => setUse2D(true)}>2D</button>
              <button type="button" aria-pressed={!use2D} onClick={() => setUse2D(false)}>3D</button>
              {!reducedMotion && !farView && <button type="button" aria-pressed={follow} onClick={() => setFollow(!follow)}>Follow</button>}
              {!farView && <button type="button" disabled={orbitTrack?.key !== orbitKey} onClick={fitOrbit}>Fit orbit</button>}
              {isLagrangeTarget(farTarget) && (['L1', 'L2', 'both'] as const).map((point) => <button key={point} type="button"
                aria-pressed={farTarget.kind === 'point' && farTarget.point === point}
                onClick={() => setFarTarget({ kind: 'point', point })}>{point === 'both' ? 'Both' : point}</button>)}
              {inertialView && (['inner', 'outer', 'heliosphere'] as DeepPreset[]).map((preset) => <button key={preset} type="button"
                aria-pressed={farTarget?.kind === 'preset' && farTarget.preset === preset}
                onClick={() => setFarTarget({ kind: 'preset', preset })}>{preset === 'inner' ? 'Inner planets' : preset === 'outer' ? 'Outer planets' : 'Heliosphere'}</button>)}
              {farView && <button type="button" onClick={goHome}>Earth</button>}
            </div>
            <div className="map-controls">
              <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => viewer()?.camera.zoomIn(1_500_000)}><ZoomIn size={17}/></button>
              <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => viewer()?.camera.zoomOut(1_500_000)}><ZoomOut size={17}/></button>
              <button type="button" title="Reset view" aria-label="Reset view" onClick={() => viewer()?.camera.setView({ destination: Cartesian3.fromDegrees(18, 22, 23_000_000) })}><LocateFixed size={16}/></button>
              <button type="button" className="find-satellite" disabled={farTarget ? farTarget.kind !== 'spacecraft' && farTarget.kind !== 'deep' : autoInertial || !selectedPosition} onClick={() => {
                if (!farTarget) return findSatellite()
                setFarFlight((value) => value + 1)
              }}>{farTarget ? 'Find spacecraft' : 'Find satellite'}</button>
            </div>
          </div>
          <div className="map-footer">
            <div className="map-legend" role="group" aria-label="Orbit legend">
              <span><i className="legend-dot" aria-hidden="true"/> Satellite</span>
              <span><i className="legend-line legend-past" aria-hidden="true" style={{ color: orbitColors.past }}/> Past</span>
              <span><i className="legend-line" aria-hidden="true" style={{ color: orbitColors.upcoming }}/> Upcoming</span>
              {!farView && <span><i className="legend-arrow" aria-hidden="true"/> Direction of travel</span>}
              {inertialView && showPlanetOrbits && <span><i className="legend-line" aria-hidden="true" style={{ color: '#9aa7b5' }}/> Planet orbit</span>}
              {isLagrangeTarget(farTarget) && showHalos && <span><i className="legend-line legend-past" aria-hidden="true" style={{ color: '#b5bfcb' }}/> Simulated halo</span>}
              {groundStationId!==''&&<span><i className="station-dot" aria-hidden="true"/> Observer</span>}
              {!farView && <button className={`ground-track-toggle ${showGroundTrack?'active':''}`} aria-pressed={showGroundTrack} onClick={() => setShowGroundTrack(!showGroundTrack)}>
                <i className="ground-line" style={{ background: `linear-gradient(90deg, ${orbitColors.past}, ${orbitColors.upcoming})` }}/> Ground track
              </button>}
            </div>
            <div className="map-status">
              <StatusMessage message={satelliteVisibilityMessage}/>
              <div className="map-imagery-status">
                <StatusMessage message={mapError || (mapLoading ? 'Loading map imagery…' : undefined)} error={Boolean(mapError)}/>
                {mapError && <button type="button" className="filter" onClick={retryGlobe}>Retry map imagery</button>}
              </div>
              <StatusMessage message={orbitMessage} error={Boolean(orbitError)}/>
            </div>
            <div className="coordinates">{position ? `${position.latitude.toFixed(2)}° ${position.latitude >= 0?'N':'S'}  /  ${Math.abs(position.longitude).toFixed(2)}° ${position.longitude >= 0?'E':'W'}` : ''}</div>
          </div>
        </>}
      </div>
      <aside id="satellite-details" aria-label="Satellite details" tabIndex={-1}
        className={`sidebar right-panel ${rightTab === 'images' ? 'imagery-panel' : ''} ${mobilePanel === 'details' ? 'mobile-panel-open' : ''}`}>
        <div className="details-header">
          <nav className="detail-tabs" id="information-tabs" tabIndex={-1} role="tablist" aria-label="Information panels">
            {detailTabs.map(({ id, label, Icon }, index) => <button key={id} id={`tab-${id}`} role="tab" aria-controls={`panel-${id}`} aria-selected={rightTab === id} aria-label={label} title={label} tabIndex={rightTab === id ? 0 : -1} className={rightTab === id ? 'active' : ''} onKeyDown={(event) => handleTabKeys(event, index)} onClick={() => setRightTab(id)}><Icon size={17}/></button>)}
          </nav>
          {(rightTab === 'object' || rightTab === 'images') && isDeepTarget(farTarget) && (deepSpacecraft
            ? <DeepSpaceHeader spacecraft={deepSpacecraft} live={deepLiveValues}/>
            : <div className="object-title"><div>
              <h1>{farTarget.kind === 'preset' ? farTarget.preset === 'inner' ? 'Inner planets' : farTarget.preset === 'outer' ? 'Outer planets' : 'Heliosphere' : 'Deep space'}</h1>
              <div className="object-sub">Sun-centred view</div>
            </div></div>)}
          {(rightTab === 'object' || rightTab === 'images') && isLagrangeTarget(farTarget) && (farSpacecraft
            ? <LagrangeHeader spacecraft={farSpacecraft} live={farLive}/>
            : <div className="object-title"><div>
              <h1>{farTarget.kind === 'point' && farTarget.point !== 'both' ? `Sun–Earth ${farTarget.point}` : 'Sun–Earth L1 and L2'}</h1>
              <div className="object-sub">Lagrange {farTarget.kind === 'point' && farTarget.point !== 'both' ? 'point' : 'points'} <i>·</i> Sun–Earth rotating view</div>
            </div></div>)}
          {(rightTab === 'object' || rightTab === 'images') && !farTarget && <>
            <div className="object-title">
              <div>
                <h1>{selectedName}</h1>
                <div className="object-sub">NORAD {selectedId} <i>·</i> {orbitalElements?.category ?? 'Satellite'}
                  {orbitalElements?.is_demo && <> <i>·</i> Sample TLE</>}
                  {orbitalElements?.tle_stale && <> <i>·</i> Stale TLE</>}
                  {orbitalElements && !orbitalElements.tle_stale && orbitalElements.tle_age_hours > 24 && <> <i>·</i> Aging TLE</>}
                </div>
              </div>
              {selectedSatellite && <SatelliteShare key={selectedId} name={satelliteDisplayName(selectedSatellite)}
                satelliteId={selectedId} source={dataSource} currentTime={currentAnimationTime}/>}
            </div>
            <dl className="object-measurements">
              <div><dt>Altitude</dt><dd>{selectedPosition ? `${selectedPosition.altitude_km.toFixed(1)} km` : '—'}</dd></div>
              <div><dt>Speed</dt><dd>{selectedPosition ? `${selectedPosition.velocity_km_s.toFixed(2)} km/s` : '—'}</dd></div>
              <div><dt>Orbit period</dt><dd>{orbitalParameters ? `${orbitalParameters.orbital_period_minutes.toFixed(1)} min` : '—'}</dd></div>
            </dl>
          </>}
        </div>
        <div role="tabpanel" id="panel-object" aria-labelledby="tab-object" hidden={rightTab !== 'object'} tabIndex={0}>{rightTab === 'object' && isDeepTarget(farTarget) && <>
          {deepSpacecraft ? <DeepSpaceDetails key={deepSpacecraft.id} spacecraft={deepSpacecraft} live={deepLiveValues} time={simulationTime}
            windowAt={new Date((deepBlock + 0.5) * 120 * 86_400_000).toISOString()}
            fetchedAt={deepTrajectory?.fetchedAt ?? null} message={deepMessage}/> : <>
            <section className="about-card">
              <h3>Sun-centred view</h3>
              <p>Planets and far-away spacecraft are drawn at their real positions from JPL Horizons, around the Sun. Markers keep a fixed size on screen; the planets and spacecraft themselves would be far too small to see.</p>
              <p>Voyager 1 is more than 170 times farther from the Sun than Earth is. Its signals take about a day to reach us.</p>
            </section>
            <StatusMessage message={deepDataError}/>
          </>}
          <button className="filter back-to-earth" onClick={() => setFarTarget(null)}>Back to {selectedSatellite ? satelliteDisplayName(selectedSatellite) : 'Earth'}</button>
        </>}{rightTab === 'object' && isLagrangeTarget(farTarget) && <>
          {farSpacecraft ? <LagrangeDetails key={farSpacecraft.id} spacecraft={farSpacecraft} live={farLive} time={simulationTime}
            windowAt={new Date((lagrangeBlock + 0.5) * 30 * 86_400_000).toISOString()}
            fetchedAt={farTrajectory?.fetchedAt ?? null} trajectoryError={farTrajectoryMessage}/> : <>
            <section className="about-card">
              <h3>Lagrange points</h3>
              <p>L1 and L2 lie on the Sun–Earth line about 1.5 million km from Earth: L1 towards the Sun, L2 away from it. Spacecraft there circle the point on large halo orbits and need regular station-keeping.</p>
              <p>The dashed loops are idealized halos from a three-body simulation. Their size is representative and their phase is arbitrary; they are not any spacecraft’s actual path.</p>
            </section>
            <StatusMessage message={lagrangeDataError}/>
            {(['L1', 'L2'] as const).filter((point) => farTarget.kind === 'point' && (farTarget.point === 'both' || farTarget.point === point)).map((point) =>
              <section key={point} aria-label={`${point} spacecraft`}>
                <h2 className="section-label details-label">Spacecraft at {point}</h2>
                <div className="lagrange-buttons">{lagrangeList?.spacecraft.filter((item) => item.classification === point).map((item) =>
                  <button key={item.id} className="filter" onClick={() => setFarTarget({ kind: 'spacecraft', id: item.id })}>{item.name}</button>)}</div>
              </section>)}
          </>}
          <button className="filter back-to-earth" onClick={() => setFarTarget(null)}>Back to {selectedSatellite ? satelliteDisplayName(selectedSatellite) : 'Earth'}</button>
        </>}{rightTab === 'object' && !farTarget && <>
          <div className="position-card">
            <div className="card-head"><span><LocateFixed size={14}/> Predicted position</span><span className="live-text">SGP4</span></div>
            <StatusMessage message={positionMessage} error={Boolean(positionError)}/>
            <div className="coords-grid">
              <div><small>Latitude</small><strong>{selectedPosition ? `${Math.abs(selectedPosition.latitude).toFixed(4)}° ${selectedPosition.latitude >= 0 ? 'N' : 'S'}` : '—'}</strong></div>
              <div><small>Longitude</small><strong>{selectedPosition ? `${Math.abs(selectedPosition.longitude).toFixed(4)}° ${selectedPosition.longitude >= 0 ? 'E' : 'W'}` : '—'}</strong></div>
            </div>
          </div>
          <section className="tle-card data-card"><div className="tle-heading"><span><Database size={13}/> Mission and spacecraft</span><span className="data-source-tag">ESA DISCOS</span></div><StatusMessage message={discosLoading ? 'Loading ESA metadata…' : discosError || (!discosMetadata?.available || !discosMetadata.metadata ? 'No ESA metadata record is available for this NORAD ID.' : '')} error={Boolean(discosError)}/>{!discosLoading && !discosError && discosMetadata?.available && discosMetadata.metadata && <><div className="metadata-grid"><div><small>Mission</small><b>{discosMetadata.metadata.mission||'Not supplied by ESA'}</b></div><div><small>Object type</small><b>{discosMetadata.metadata.object_class||'Not supplied by ESA'}</b></div><div><small>Mass</small><b>{discosMetadata.metadata.mass_kg!=null?`${discosMetadata.metadata.mass_kg.toLocaleString()} kg`:'Not supplied by ESA'}</b></div><div><small>Shape</small><b>{discosMetadata.metadata.shape||'Not supplied by ESA'}</b></div><div className="metadata-wide"><small>Dimensions</small><b>{formatDimensions(discosMetadata.metadata.dimensions_m)}</b></div>{discosMetadata.metadata.launch_epoch&&<div><small>Launch</small><b>{new Date(discosMetadata.metadata.launch_epoch).toISOString().slice(0,10)}</b></div>}{discosMetadata.metadata.operators.length>0&&<div className="metadata-wide"><small>Operator</small><b>{discosMetadata.metadata.operators.join(' · ')}</b></div>}</div><div className="metadata-credit"><a href="https://discosweb.esoc.esa.int/" target="_blank" rel="noreferrer">ESA DISCOSweb</a> · {discosMetadata.cache_stale?'cached · last successful refresh ':'updated '}{formatUtc(discosMetadata.fetched_at)}</div></>}</section>
          {selectedSatellite && <MissionSummary key={`${dataSource}:${selectedId}:${serverEpoch}`} satelliteId={selectedId} dataSource={dataSource}/>}
          {(selectedSatellite?.mission_collections?.length || selectedPosition) && <section className="orbit-types" aria-labelledby="orbit-types-heading">
            <h2 id="orbit-types-heading" className="section-label details-label">Mission and orbit type</h2>
            {selectedSatellite?.mission_collections?.length ? <p className="orbit-type-line"><b>{selectedSatellite.mission_collections.map((id) => missionCollections[id]).join(' · ')}</b> collection</p> : null}
            {selectedPosition && (selectedPosition.orbit_tags?.length ? selectedPosition.orbit_tags.map((tag) =>
              <p key={tag} className="orbit-type-line"><span className="orbit-tag">{tag}</span> <b>{orbitTagInfo[tag].label}.</b> {orbitTagInfo[tag].description}</p>) :
              <p className="orbit-type-line">Neither sun-synchronous nor polar.</p>)}
          </section>}
          <section aria-labelledby="orbital-details-heading">
            <h2 id="orbital-details-heading" className="section-label details-label">Orbital details</h2>
            <dl className="metric-grid">
              <div className="metric"><dt>Inclination</dt><dd>{orbitalParameters ? `${orbitalParameters.inclination_deg.toFixed(2)}°` : '—'}</dd><dd>Orbit tilt relative to Earth’s equator.</dd></div>
              <div className="metric"><dt>Eccentricity</dt><dd>{orbitalParameters?.eccentricity?.toFixed(4) ?? '—'}</dd><dd>How elongated the orbit is. A circle has a value of 0.</dd></div>
              <div className="metric"><dt>Apogee</dt><dd>{orbitalParameters ? `${orbitalParameters.apogee_altitude_km.toFixed(0)} km` : '—'}</dd><dd>Estimated altitude at the farthest point.</dd></div>
              <div className="metric"><dt>Perigee</dt><dd>{orbitalParameters ? `${orbitalParameters.perigee_altitude_km.toFixed(0)} km` : '—'}</dd><dd>Estimated altitude at the closest point.</dd></div>
              <div className="metric"><dt>Node drift</dt><dd>{orbitalParameters?.nodal_precession_deg_per_day != null ? `${orbitalParameters.nodal_precession_deg_per_day >= 0 ? '+' : ''}${orbitalParameters.nodal_precession_deg_per_day.toFixed(3)}°/day` : '—'}</dd><dd>How fast Earth’s bulge turns the orbit plane. The Sun moves +0.986°/day.</dd></div>
              {orbitalParameters?.ltan_hours != null && <div className="metric"><dt>Node local time</dt><dd>{formatSolarTime(orbitalParameters.ltan_hours)} / {formatSolarTime((orbitalParameters.ltan_hours + 12) % 24)}</dd><dd>Local solar time at the northbound / southbound equator crossing, at TLE epoch.</dd></div>}
            </dl>
          </section>
        </>}</div>
        <div role="tabpanel" id="panel-images" aria-labelledby="tab-images" hidden={rightTab !== 'images'} tabIndex={0}>
          <section className="tle-card imagery-card">
            <div className="tle-heading"><span><Globe2 size={13}/> Images</span><span className="data-source-tag">NASA · Wikimedia</span></div>
            <p className="images-help">{farTarget ? `Images are available for Earth-orbit satellites. These are for ${selectedSatellite ? satelliteDisplayName(selectedSatellite) : 'the selected satellite'}.` : 'Browse spacecraft photos and imagery linked to this satellite or its mission.'}</p>
            <button className="load-images-button" onClick={loadImages} disabled={imagesLoading}><Globe2 size={14}/>{imagesLoading ? 'Loading images…' : imagesRequested ? 'Reload images' : 'Load images'}</button>
            {imagesRequested && <div className="image-results">
              <div className="image-result">
                <strong>Spacecraft photos</strong>
                <StatusMessage message={imagesLoading ? 'Searching NASA and Wikimedia Commons…' : imagesError || (!satelliteImages?.spacecraft_photos.results.length ? satelliteImages?.spacecraft_photos.message || '' : '')} error={Boolean(imagesError)}/>
                {satelliteImages?.spacecraft_photos.results.map((photo) => <SatelliteImage key={photo.image_url} image={photo}/>)}
              </div>
              <div className="image-result">
                <strong>Satellite and mission imagery</strong>
                {satelliteImages?.satellite_imagery.direct_products.length ? satelliteImages.satellite_imagery.direct_products.map((product) =>
                  <SatelliteImage key={product.image_url} image={product}/>) : <>
                  <p className="mission-image-note">{satelliteImages?.satellite_imagery.message || satelliteImages?.satellite_imagery.fallback_message}</p>
                  {satelliteImages?.satellite_imagery.mission_fallback.length ? <>
                    <div className="mission-fallback-label">Mission-related images · Capture source unverified</div>
                    {satelliteImages.satellite_imagery.mission_fallback.map((photo) => <SatelliteImage key={photo.image_url} image={photo}/>)}
                  </> : <StatusMessage message={imagesLoading ? 'Checking direct and mission imagery…' : satelliteImages?.satellite_imagery.fallback_message || 'No direct or mission-related imagery was found.'} error={Boolean(imagesError)}/>}
                </>}
              </div>
            </div>}
          </section>
        </div>
        <div role="tabpanel" id="panel-observation" aria-labelledby="tab-observation" hidden={rightTab !== 'observation'} tabIndex={0}>{rightTab === 'observation' && <>
          <h2 className="tab-heading">Ground stations</h2><p className="tab-description">Choose an observer location to calculate when {selectedSatellite?.name??'the selected satellite'} rises above the horizon.</p>
          <button ref={mapPickButton} disabled={!globeReady} aria-pressed={pickingStationLocation} className={`map-pick-button ${pickingStationLocation?'active':''}`} onClick={()=>{const next=!pickingStationLocation;mapPickingRef.current=next;setPickingStationLocation(next);if(next)globeEl.current?.focus()}}><MapPin size={15}/>{pickingStationLocation?'Click the globe to set location':'Pick location on map'}</button>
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
                <button title="Refresh predictions" aria-label="Refresh predictions" disabled={groundStationId === '' || passLoading} onClick={() => setPassRefresh((value) => value + 1)}><Activity size={13}/></button>
              </div>
              <StatusMessage className="pass-result" message={passLoading ? 'Calculating upcoming passes…' : passError || (
                groundStationId === '' ? (!stationsLoading && !stationsError ? 'Choose or add an observer to predict passes.' : '')
                  : passWindow && passWindow.passes.length === 0 ? 'No pass above the elevation mask in 24h.' : ''
              )} error={Boolean(passError)}/>
              {!passLoading && !passError && !!passWindow?.passes.length &&
                <UpcomingPasses predictions={passWindow.passes} at={simulationTime}/>}
            </div>
          </div>
          {!showStationForm && <StatusMessage message={stationActionError} error={Boolean(stationActionError)}/>}
        </>}</div>
        <div role="tabpanel" id="panel-about" aria-labelledby="tab-about" hidden={rightTab !== 'about'} tabIndex={0}>{rightTab === 'about' && <>
          <h2 className="tab-heading">Predicted positions, clearly explained</h2><p className="tab-description">Satellite locations shown here are orbital predictions, not live GPS telemetry.</p>
          <section className="tle-card">
            <div className="tle-heading">
              <span><Layers3 size={14}/> Orbital elements</span>
              {orbitalElements && <span className={`tle-age ${orbitalElements.tle_stale ? 'stale' : ''}`}>
                {orbitalElements.tle_stale ? 'Stale · ' : ''}Age {orbitalElements.tle_age_hours.toFixed(1)} h
              </span>}
            </div>
            <p>{orbitalElements?.name ?? 'Selected satellite'}</p>
            <p className="tle-epoch">TLE epoch <b>{orbitalElements ? formatUtc(orbitalElements.tle_epoch) : '—'}</b></p>
            {lastCatalogueSync && <p className="tle-epoch">
              Latest CelesTrak group sync <b><time dateTime={lastCatalogueSync}>{formatUtc(lastCatalogueSync)}</time></b>
            </p>}
            <StatusMessage message={catalogueStatus}/>
            {catalogError && satellites.length > 0 && <p>Catalogue refresh failed. Showing the last loaded catalogue.</p>}
            {catalogError && dataSource === 'sample' && <p role="status">Sample catalogue unavailable.</p>}
            {catalogueFreshness?.partial && dataSource !== 'sample' && <p>Some configured CelesTrak groups are unavailable.</p>}
            {orbitalElements?.tle_stale && <p className="tle-warning">These orbital elements are stale. Predictions may be less accurate.</p>}
            {orbitalElements && <div className="tle-provider"><span className="provider-mark"><Sparkles size={12}/></span>
              {orbitalElements.is_demo ? 'SatNOGS sample' : 'CelesTrak'} <i/> SGP4
            </div>}
            <label className="source-select-wrap">
              <span>Orbital data source</span>
              <select value={dataSource} onChange={(event) => {
                preferredSource.current = event.target.value as typeof dataSource
                setDataSource(preferredSource.current)
                setCatalogNotice('')
              }}>
                <option value="auto">Auto</option>
                <option value="sample">Sample</option>
                <option value="celestrak">CelesTrak</option>
              </select>
            </label>
          </section>
          <section className="about-card"><h3>How calculations work</h3><p>The backend retrieves Two-Line Element (TLE) sets and propagates them to the selected time with SGP4. The resulting TEME position is transformed to an Earth-fixed frame for display on the globe.</p></section>
          <section className="about-card"><h3>Marker scale and prediction limits</h3><p>The marker is sized for visibility on your screen. Its size and glow don’t represent the spacecraft’s dimensions or the uncertainty of its position. The ground track shows where the predicted path passes over Earth.</p><p>A TLE describes an orbit at a reference time called its epoch. Predictions tend to become less reliable farther from that time, and a maneuver after the epoch can shift the actual path. The app shows the TLE’s age and flags old elements. See <a href="https://ssd.jpl.nasa.gov/horizons/manual.html" target="_blank" rel="noreferrer">NASA JPL’s prediction guidance</a>.</p></section>
          <section className="about-card"><h3>Data sources</h3><p>CelesTrak supplies live TLEs. Mission summaries come from Wikipedia. Spacecraft facts come from <a href="https://discosweb.esoc.esa.int/" target="_blank" rel="noreferrer">ESA DISCOSweb</a>; sat-orbit acknowledges ESA’s work maintaining this catalogue. NASA’s <a href="https://images.nasa.gov/" target="_blank" rel="noreferrer">Image and Video Library</a> and <a href="https://commons.wikimedia.org/" target="_blank" rel="noreferrer">Wikimedia Commons</a> provide spacecraft and mission photos. NASA GIBS provides Earth-observation products for supported platforms. Image results load only when requested; TLE positions remain SGP4 predictions.</p></section>
          <section className="about-card"><h3>New here?</h3><p>Take the quick tour of finding a satellite, moving around the globe and controlling time.</p>
            <button type="button" className="filter walkthrough-replay" onClick={() => setWalkthroughOpen(true)}>Show the walkthrough</button></section>
          <section className="about-card"><h3>Inspiration</h3><p>Inspired by <a href="https://github.com/EnguerranVidal/PySatTracker" target="_blank" rel="noreferrer">PySatTracker</a>. sat-orbit is an independent project.</p></section>
        </>}</div>
      </aside>
    </section>
    <nav className="mobile-panels" aria-label="Dashboard panels">
      <button className="filter" aria-controls="satellite-catalogue" aria-expanded={mobilePanel === 'catalogue'}
        onClick={() => setMobilePanel((current) => current === 'catalogue' ? null : 'catalogue')}>Catalogue</button>
      <button className="filter" aria-controls="satellite-details" aria-expanded={mobilePanel === 'details'}
        onClick={() => setMobilePanel((current) => current === 'details' ? null : 'details')}>Satellite details</button>
    </nav>
    <footer className="timeline" id="simulation-controls" tabIndex={-1}>
      <div className="time-info"><Activity size={16}/><span>Simulation time</span><button className="time-step" title="Back one minute" onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()-60_000));setIsPlaying(false)}}><SkipBack size={12}/></button><button className="playback-toggle" title={isPlaying?'Pause':'Resume'} aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'} onClick={()=>{if(isPlaying)setSimulationTime(currentAnimationTime());setIsPlaying(!isPlaying)}}>{isPlaying?<Pause size={13}/>:<Play size={13}/>}</button><button className="time-step" title="Forward one minute" onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()+60_000));setIsPlaying(false)}}><SkipForward size={12}/></button>
        <select className="speed-select" aria-label="Simulation speed" value={speed} onChange={(event) => {
          const nextSpeed = simulationSpeeds[event.currentTarget.selectedIndex]
          if (nextSpeed === undefined) return
          setSimulationTime(currentAnimationTime())
          setSpeed(nextSpeed)
        }}>
          {simulationSpeeds.map((value) => <option key={value} value={value}>{speedLabel(value)}</option>)}
        </select>
      </div>
      <div className="timeline-track"><span className="tick-label start">−30 min</span><div className="track-line"><i/><i/><i/><i/><i/><i/><i/><i/><i/><div className="time-marker" style={{left:`${markerPercent}%`}}><span/></div></div>
        <input className="timeline-slider" aria-label={scrubberAnchor === null
          ? 'Simulation time within 30 minutes of now'
          : 'Simulation time within 30 minutes of the chosen time'}
          type="range" min={-1800} max={1800} step={30} value={sliderOffset} onChange={(event) => {
            setSimulationTime(new Date((scrubberAnchor ?? Date.now()) + Number(event.target.value) * 1000))
            setIsPlaying(false)
          }}/>
        <span className="tick-label end">+30 min</span>
      </div>
      <div className="timeline-actions">
        <SimulationTimePicker currentTime={currentAnimationTime} onJump={(time) => {
          setSimulationTime(time)
          setScrubberAnchor(time.getTime())
          setIsPlaying(false)
        }}/>
        <button className="now-button" data-simulated={viewingSimulatedTime} onClick={() => {
          setSimulationTime(new Date())
          setScrubberAnchor(null)
          setSpeed(1)
          setIsPlaying(!reducedMotion)
        }}><span/> Return to now</button>
      </div>
    </footer>
    <dialog ref={settingsDialog} className="settings-modal" aria-labelledby="settings-title" onClick={(event) => {
      if (event.target !== event.currentTarget) return
      const bounds = event.currentTarget.getBoundingClientRect()
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        event.currentTarget.close()
      }
    }}><header><h2 id="settings-title">Settings</h2><button className="icon-button" aria-label="Close settings" onClick={() => settingsDialog.current?.close()}><X size={17}/></button></header><div className="settings-options">
      <label><span><strong>Dark basemap</strong><small>Use a dark map when satellite imagery is off.</small></span><input type="checkbox" checked={darkBasemap} onChange={(event)=>setDarkBasemap(event.target.checked)}/></label>
      <label><span><strong>Satellite imagery</strong><small>Use the ArcGIS World Imagery basemap.</small></span><input type="checkbox" checked={showSatelliteImagery} onChange={(event)=>setShowSatelliteImagery(event.target.checked)}/></label>
      <label><span><strong>Country labels</strong><small>Show country names and borders on the map.</small></span><input type="checkbox" checked={showCountryLabels} onChange={(event)=>setShowCountryLabels(event.target.checked)}/></label>
      <label><span><strong>Star background</strong><small>Available in 3D; fades out in 2D.</small></span><input type="checkbox" checked={showStars} onChange={(event)=>setShowStars(event.target.checked)}/></label>
      <label><span><strong>Sun</strong><small>Show the Cesium Sun object in 3D.</small></span><input type="checkbox" checked={showSun} onChange={(event)=>setShowSun(event.target.checked)}/></label>
      <label><span><strong>Moon</strong><small>Show the Cesium Moon object in 3D.</small></span><input type="checkbox" checked={showMoon} onChange={(event)=>setShowMoon(event.target.checked)}/></label>
      <label><span><strong>Planet orbits</strong><small>Fade in planetary orbits when zooming far away from Earth.</small></span><input type="checkbox" checked={showPlanetOrbits} onChange={(event)=>setShowPlanetOrbits(event.target.checked)}/></label>
      <label><span><strong>Simulated halo orbits</strong><small>Show idealized three-body halo loops around L1 and L2.</small></span><input type="checkbox" checked={showHalos} onChange={(event)=>setShowHalos(event.target.checked)}/></label>
    </div>
      <StatusMessage message={showSatelliteImagery ? imageryError || (!imageryReady || tilesLoading ? 'Loading satellite imagery…' : '') : undefined} error={showSatelliteImagery && Boolean(imageryError)}/>
      <StatusMessage message={showCountryLabels ? countryLabelsError || (!countryLabelsReady ? 'Loading country labels…' : '') : undefined} error={showCountryLabels && Boolean(countryLabelsError)}/>
    </dialog>
    <Walkthrough open={walkthroughOpen && (globeReady || Boolean(globeError))} onClose={() => setWalkthroughOpen(false)}/>
  </main>
}
