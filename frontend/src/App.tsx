import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArcGisMapServerImageryProvider, BoundingSphere, buildModuleUrl, CallbackPositionProperty, Cartesian2, Cartesian3, Cartographic, Color, ConstantPositionProperty, ConstantProperty, Credit, Entity, ImageryLayer, IntersectionTests, Ion, Moon, Ray, SceneMode, SceneTransforms, ScreenSpaceEventHandler, ScreenSpaceEventType, SkyBox, Sun, TileMapServiceImageryProvider, UrlTemplateImageryProvider, Viewer } from 'cesium'
import { Activity, Crosshair, Database, Globe2, Images, Info, Layers3, LocateFixed, MapPin, Maximize2, Minimize2, Orbit, Pause, Play, Radio, Satellite, Settings2, SkipBack, SkipForward, Sparkles, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import { createOrbitPath, interpolateOrbitPosition, orbitColors, trajectoryRequest, type OrbitSample } from './orbitPath'
import { loadPreferences, savePreferences, simulationSpeeds } from './preferences'
import { UpcomingPasses, type PassPrediction } from './UpcomingPasses'
import { SatelliteCatalogue } from './SatelliteCatalogue'
import { readSatelliteLink, SatelliteShare, setSatelliteLinkParams } from './SatelliteShare'
import { SatelliteSwitcher } from './SatelliteSwitcher'
import { satelliteDisplayName, type Satellite as CatalogueSatellite } from './satelliteSearch'
import { formatLocalTime, SimulationTimePicker } from './SimulationTimePicker'

type Position = { satellite_id: number; name: string; category: string; timestamp: string; latitude: number; longitude: number; altitude_km: number; velocity_km_s: number; ecef_km: number[]; ground_ecef_km: number[]; tle_epoch: string; tle_age_hours: number; tle_stale: boolean; is_demo?: boolean; orbital_parameters: { inclination_deg: number; eccentricity?: number; orbital_period_minutes: number; apogee_altitude_km: number; perigee_altitude_km: number }; source: string }
type DiscosMetadata = { norad_id: number; name: string | null; cospar_id: string | null; object_class: string | null; mission: string | null; mass_kg: number | null; shape: string | null; dimensions_m: { width: number | null; height: number | null; depth: number | null; diameter: number | null; span: number | null }; first_epoch: string | null; launch_epoch: string | null; operators: string[]; active: boolean | null }
type MetadataResponse = { available: boolean; fetched_at: string; source: string; source_url: string; cache_stale?: boolean; metadata: DiscosMetadata | null }
type MissionSummaryResponse = { summary: string | null; source_url: string | null }
type CatalogueFreshness = {
  status: 'sample' | 'sample_fallback' | 'snapshot' | 'cached' | 'mixed' | 'synced'
  last_synced_at: string | null
  partial: boolean
}
type ImageResult = { category: 'spacecraft' | 'direct_platform' | 'mission_related'; title: string; image_url: string; source: string; source_url: string; date_created?: string | null; credit?: string; note?: string; platform?: string; layer_id?: string; imagery_date?: string; message?: string }
type SatelliteImages = {
  spacecraft_photos: { available: boolean; results: ImageResult[]; message: string | null; sources: string[] }
  satellite_imagery: { direct_products: ImageResult[]; mission_fallback: ImageResult[]; message: string | null; fallback_message: string | null }
}
type GroundStation = { id: number; name: string; latitude: number; longitude: number; altitude_m: number; min_elevation_deg: number }
const API = import.meta.env.VITE_API_BASE_URL || '/api'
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

function ImagePreview({ src, alt, href }: { src: string; alt: string; href?: string }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const ready = status === 'ready'
  const image = status !== 'error' && <img className="gibs-preview" hidden={!ready} src={src} alt={alt} onLoad={() => setStatus('ready')} onError={() => setStatus('error')}/>
  return <>
    <StatusMessage message={status === 'loading' ? 'Downloading image…' : status === 'error' ? 'Image could not be downloaded. Reload images to try again.' : undefined} error={status === 'error'}/>
    {href ? <a className="spacecraft-image-link" hidden={!ready} href={href} target="_blank" rel="noreferrer">{image}</a> : image}
  </>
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
  const preferredSource = useRef(initialPreferences.dataSource)
  const globeEl = useRef<HTMLDivElement>(null)
  const retryGlobeButton = useRef<HTMLButtonElement>(null)
  const restoreGlobeFocus = useRef(false)
  const imageRequestRef = useRef<AbortController | null>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const satelliteRef = useRef<Entity | null>(null)
  const refreshTrackingRef = useRef<(at: Date) => void>(() => {})
  const orbitTrackRef = useRef<{ key: string; samples: OrbitSample[] } | null>(null)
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
  const [discosLoading, setDiscosLoading] = useState(true)
  const [discosError, setDiscosError] = useState('')
  const [satelliteImages, setSatelliteImages] = useState<SatelliteImages | null>(null)
  const [imagesLoading, setImagesLoading] = useState(false)
  const [imagesRequested, setImagesRequested] = useState(false)
  const [imagesError, setImagesError] = useState('')
  const [satellites, setSatellites] = useState<CatalogueSatellite[]>([])
  const [catalogueFreshness, setCatalogueFreshness] = useState<CatalogueFreshness | null>(null)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')
  const [selectedId, setSelectedId] = useState(sharedSatellite?.id ?? initialPreferences.selectedId)
  const [dataSource, setDataSource] = useState(sharedSatellite?.source ?? initialPreferences.dataSource)
  const [favoriteIds, setFavoriteIds] = useState(initialPreferences.favoriteIds)
  const [recentIds, setRecentIds] = useState(initialPreferences.recentIds)
  const [catalogNotice, setCatalogNotice] = useState('')
  const [groundStations, setGroundStations] = useState<GroundStation[]>([])
  const [stationsLoading, setStationsLoading] = useState(true)
  const [stationsError, setStationsError] = useState('')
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
  const [positionError, setPositionError] = useState('')
  const [orbitError, setOrbitError] = useState('')
  const [orbitTrack, setOrbitTrack] = useState<{ key: string; samples: OrbitSample[] } | null>(null)
  const [follow, setFollow] = useState(initialPreferences.follow)
  const [showGroundTrack, setShowGroundTrack] = useState(initialPreferences.showGroundTrack)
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
  const [countryLabelsError, setCountryLabelsError] = useState('')
  const [countryLabelsReady, setCountryLabelsReady] = useState(false)
  const [darkBasemap, setDarkBasemap] = useState(initialPreferences.darkBasemap)
  const [showSatelliteImagery, setShowSatelliteImagery] = useState(initialPreferences.showSatelliteImagery)
  const [use2D, setUse2D] = useState(initialPreferences.use2D)
  const [globeAttempt, setGlobeAttempt] = useState(0)
  const [globeReady, setGlobeReady] = useState(false)
  const [globeError, setGlobeError] = useState('')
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
  playingRef.current = isPlaying && !reducedMotion
  speedRef.current = speed
  positionRef.current = position

  useEffect(() => {
    animationAnchorRef.current = { time: simulationTime.getTime(), wall: performance.now() }
  }, [simulationTime, isPlaying, speed, reducedMotion])

  useEffect(() => {
    savePreferences({
      selectedId, favoriteIds, recentIds, dataSource: preferredSource.current, follow, showGroundTrack, showStars, showSun, showMoon,
      showCountryLabels, darkBasemap, showSatelliteImagery, use2D, simulationSpeed: speed,
      groundStationId: activeGroundStation ?? initialPreferences.groundStationId,
    })
  }, [selectedId, favoriteIds, recentIds, dataSource, follow, showGroundTrack, showStars, showSun, showMoon,
    showCountryLabels, darkBasemap, showSatelliteImagery, use2D, speed, activeGroundStation, initialPreferences])

  const selectSatellite = useCallback((id: number) => {
    const fromMobileCatalogue = window.matchMedia('(max-width: 879px)').matches &&
      document.activeElement?.closest('#satellite-catalogue')
    pendingSharedId.current = undefined
    setCatalogNotice('')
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
  const usingSatelliteImagery = showSatelliteImagery && imageryReady
  const imageryProblem = (showSatelliteImagery ? imageryError : '') || (usingSatelliteImagery ? '' : basemapError)
  const mapError = imageryProblem || (showCountryLabels ? countryLabelsError : '')
  const mapLoading = !imageryProblem && (tilesLoading || (showSatelliteImagery ? !imageryReady : !basemapReady))
  const currentAnimationTime = () => {
    const anchor = animationAnchorRef.current
    const elapsed = isPlaying && !reducedMotion ? performance.now() - anchor.wall : 0
    return new Date(anchor.time + elapsed * speed)
  }
  const animatedPosition = (fallback: Cartesian3) => new CallbackPositionProperty((_time, result) => {
    const anchor = animationAnchorRef.current
    const elapsed = playingRef.current ? performance.now() - anchor.wall : 0
    const at = new Date(anchor.time + elapsed * speedRef.current)
    const track = orbitTrackRef.current
    const interpolated = track?.key === orbitKey ? interpolateOrbitPosition(track.samples, at) : null
    if (interpolated) return Cartesian3.clone(interpolated, result)
    const latest = positionRef.current?.ecef_km
    return latest ? Cartesian3.fromElements(latest[0] * 1000, latest[1] * 1000, latest[2] * 1000, result) : Cartesian3.clone(fallback, result)
  }, false)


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
    if (use2D) viewer.scene.morphTo2D(0)
    const clickHandler = new ScreenSpaceEventHandler(viewer.scene.canvas)
    clickHandler.setInputAction((event: ScreenSpaceEventHandler.PositionedEvent) => {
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
      viewer.destroy()
      viewerRef.current = null
      satelliteRef.current = null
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
    if (!station) return
    stationMarkerRef.current = viewer.entities.add({ name: station.name, position: Cartesian3.fromDegrees(station.longitude, station.latitude, station.altitude_m), point: { pixelSize: 8, color: Color.fromCssColorString('#6fe0d0'), outlineColor: Color.fromCssColorString('#071018'), outlineWidth: 2 }, label: { text: station.name, font: '500 14px DM Sans, sans-serif', fillColor: Color.fromCssColorString('#b8eee7'), outlineColor: Color.fromCssColorString('#071018'), outlineWidth: 3, style: 2, pixelOffset: new Cartesian3(0, -18, 0) } })
  }, [groundStationId, groundStations, globeAttempt])

  useEffect(() => {
    let alive = true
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
  }, [initialPreferences.groundStationId])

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
  }, [selectedId])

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
  }, [dataSource])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || orbitTrack?.key !== orbitKey) return
    const primitive = viewer.scene.primitives.add(createOrbitPath(orbitTrack.samples, simulationTime, showGroundTrack))
    if (satelliteRef.current) satelliteRef.current.position = animatedPosition(Cartesian3.fromArray(orbitTrack.samples[0].ecef_km.map((km) => km * 1000)))
    viewer.scene.requestRender()
    return () => {
      if (!viewer.isDestroyed()) viewer.scene.primitives.remove(primitive)
    }
  }, [orbitTrack, orbitKey, simulationTime, showGroundTrack, globeAttempt])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    if (!selectedPosition) {
      if (satelliteRef.current) viewer.entities.remove(satelliteRef.current)
      satelliteRef.current = null
      return
    }
    const { name, satellite_id } = selectedPosition
    const label = `${name}  ·  ${satellite_id}`
    let position = satelliteRef.current?.position
    if (!(position instanceof CallbackPositionProperty)) {
      const point = Cartesian3.fromArray(selectedPosition.ecef_km.map((km) => km * 1000))
      position = orbitTrackRef.current?.key === orbitKey ? animatedPosition(point) : new ConstantPositionProperty(point)
    }
    if (!satelliteRef.current) {
      satelliteRef.current = viewer.entities.add({
        name, position,
        point: { pixelSize: 11, color: Color.fromCssColorString('#e9ff70'), outlineColor: Color.fromCssColorString('#e9ff70').withAlpha(.28), outlineWidth: 12 },
        label: { text: label, font: '600 15px DM Sans, sans-serif', fillColor: Color.WHITE, outlineColor: Color.fromCssColorString('#070b12'), outlineWidth: 3, style: 2, pixelOffset: new Cartesian2(0, -24) },
      })
    } else {
      if (satelliteRef.current.position !== position) satelliteRef.current.position = position
      satelliteRef.current.name = name
      if (satelliteRef.current.label) satelliteRef.current.label.text = new ConstantProperty(label)
    }
  }, [selectedPosition, orbitKey, globeAttempt])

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
    let orbitDetails: { period: number; category: string } | undefined

    const refresh = (at: Date) => {
      if (signal.aborted) return
      latestAt = at
      if (!positionPending && positionRequestedAt?.getTime() !== at.getTime()) {
        void updatePosition(at)
      }
      if (orbitDetails && !orbitPending && orbitRequestedAt?.getTime() !== at.getTime()) {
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
        if (data.positions.length < 2) throw new Error('Orbit response did not contain a path.')
        setOrbitTrack({ key: orbitKey, samples: data.positions })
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
  }, [selectedId, dataSource, orbitKey])

  useEffect(() => {
    refreshTrackingRef.current(simulationTime)
  }, [selectedId, dataSource, timeBucket])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || reducedMotion || !follow || !position || position.satellite_id !== selectedId) return
    const { camera } = viewer
    const destination = Cartesian3.fromArray(position.ecef_km.map((km) => km * 2400))
    camera.flyTo({ destination, duration: speed === 1 ? 1.3 : 0.8 })
    return () => { if (!viewer.isDestroyed()) camera.cancelFlight() }
  }, [follow, position, selectedId, speed, reducedMotion, globeAttempt])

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
    const { scene, camera, clock } = viewer
    const point = new Cartesian3()
    const windowPoint = new Cartesian2()
    const sightline = new Ray()
    let lastCheck = -Infinity
    let lastMessage = ''
    return scene.postRender.addEventListener(() => {
      const now = performance.now()
      if (now - lastCheck < 150) return
      lastCheck = now

      let message = ''
      const satellite = satelliteRef.current?.position?.getValue(clock.currentTime, point)
      if (satellite && scene.mode !== SceneMode.MORPHING) {
        const projected = SceneTransforms.worldToWindowCoordinates(scene, satellite, windowPoint)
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
            if (earth && earth.start < distance && earth.stop > 0) message = 'Selected satellite is behind Earth.'
          }
        }
      }
      if (message !== lastMessage) {
        lastMessage = message
        setSatelliteVisibilityMessage(message)
      }
    })
  }, [orbitKey, globeAttempt, globeError])

  const findSatellite = () => {
    const viewer = viewerRef.current
    if (!viewer || !selectedPosition) return
    const { scene, camera, clock } = viewer
    if (scene.mode === SceneMode.MORPHING) scene.completeMorph()
    const point = satelliteRef.current?.position?.getValue(clock.currentTime) ??
      Cartesian3.fromArray(selectedPosition.ecef_km.map((km) => km * 1000))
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
          selectedId={selectedId} favoriteIds={favoriteIds} onSelect={selectSatellite} onFavorite={toggleFavorite}/>
      </aside>
      <div className="globe-wrap"><div ref={globeEl} className="globe" id="orbit-map" role="region" tabIndex={globeReady ? 0 : -1} aria-label="Orbit map" aria-describedby="map-keyboard-help" onKeyDown={handleMapKeys}/>
        <p className="sr-only" id="map-keyboard-help">Use the arrow keys to move the map and plus or minus to zoom. When picking a location, press Enter to select the map center.</p><div className="globe-vignette"/>
        {!globeReady && <div className="globe-status" id="globe-status" tabIndex={-1}>
          <StatusMessage message={globeError || 'Starting the globe…'} error={Boolean(globeError)}/>
          {globeError && <button ref={retryGlobeButton} type="button" className="filter" onClick={retryGlobe}>Retry globe</button>}
        </div>}
        {globeReady && <>
          {pickingStationLocation&&<div className="map-center-target" aria-hidden="true"><Crosshair size={22}/></div>}
          {pickingStationLocation&&<div className="map-pick-hint"><MapPin size={15}/> CLICK THE MAP OR PRESS ENTER TO PICK ITS CENTER</div>}
          <div className="map-toolbar" role="group" aria-label="Map controls">
            <div className="map-controls map-view-controls">
              <button type="button" aria-pressed={use2D} onClick={() => setUse2D(true)}>2D</button>
              <button type="button" aria-pressed={!use2D} onClick={() => setUse2D(false)}>3D</button>
              {!reducedMotion && <button type="button" aria-pressed={follow} onClick={() => setFollow(!follow)}>Follow</button>}
              <button type="button" disabled={orbitTrack?.key !== orbitKey} onClick={fitOrbit}>Fit orbit</button>
            </div>
            <div className="map-controls">
              <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => viewer()?.camera.zoomIn(1_500_000)}><ZoomIn size={17}/></button>
              <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => viewer()?.camera.zoomOut(1_500_000)}><ZoomOut size={17}/></button>
              <button type="button" title="Reset view" aria-label="Reset view" onClick={() => viewer()?.camera.setView({ destination: Cartesian3.fromDegrees(18, 22, 23_000_000) })}><LocateFixed size={16}/></button>
              <button type="button" className="find-satellite" disabled={!selectedPosition} onClick={findSatellite}>Find satellite</button>
            </div>
          </div>
          <div className="map-footer">
            <div className="map-legend">
              <span><i className="legend-dot"/> POSITION</span>
              <span><i className="legend-line" style={{ backgroundColor: orbitColors.past }}/> PAST</span>
              <span><i className="legend-line" style={{ backgroundColor: orbitColors.upcoming }}/> UPCOMING</span>
              {groundStationId!==''&&<span><i className="station-dot"/> OBSERVER</span>}
              <button className={`ground-track-toggle ${showGroundTrack?'active':''}`} aria-pressed={showGroundTrack} onClick={() => setShowGroundTrack(!showGroundTrack)}>
                <i className="ground-line" style={{ background: `linear-gradient(90deg, ${orbitColors.past}, ${orbitColors.upcoming})` }}/> Ground track
              </button>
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
        className={`sidebar right-panel ${mobilePanel === 'details' ? 'mobile-panel-open' : ''}`}>
        <div className="details-header">
          <nav className="detail-tabs" id="information-tabs" tabIndex={-1} role="tablist" aria-label="Information panels">
            {detailTabs.map(({ id, label, Icon }, index) => <button key={id} id={`tab-${id}`} role="tab" aria-controls={`panel-${id}`} aria-selected={rightTab === id} aria-label={label} title={label} tabIndex={rightTab === id ? 0 : -1} className={rightTab === id ? 'active' : ''} onKeyDown={(event) => handleTabKeys(event, index)} onClick={() => setRightTab(id)}><Icon size={17}/></button>)}
          </nav>
          {(rightTab === 'object' || rightTab === 'images') && <>
            <div className="object-title">
              <div>
                <h1>{selectedSatellite ? satelliteDisplayName(selectedSatellite) : selectedPosition?.name ?? 'Satellite'}</h1>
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
        <div role="tabpanel" id="panel-object" aria-labelledby="tab-object" hidden={rightTab !== 'object'} tabIndex={0}>{rightTab === 'object' && <>
          <div className="position-card">
            <div className="card-head"><span><LocateFixed size={14}/> Predicted position</span><span className="live-text">SGP4</span></div>
            <StatusMessage message={positionMessage} error={Boolean(positionError)}/>
            <div className="coords-grid">
              <div><small>Latitude</small><strong>{selectedPosition ? `${Math.abs(selectedPosition.latitude).toFixed(4)}° ${selectedPosition.latitude >= 0 ? 'N' : 'S'}` : '—'}</strong></div>
              <div><small>Longitude</small><strong>{selectedPosition ? `${Math.abs(selectedPosition.longitude).toFixed(4)}° ${selectedPosition.longitude >= 0 ? 'E' : 'W'}` : '—'}</strong></div>
            </div>
          </div>
          <section className="tle-card data-card"><div className="tle-heading"><span><Database size={13}/> MISSION & SPACECRAFT</span><span className="data-source-tag">ESA DISCOS</span></div><StatusMessage message={discosLoading ? 'Loading ESA metadata…' : discosError || (!discosMetadata?.available || !discosMetadata.metadata ? 'No ESA metadata record is available for this NORAD ID.' : '')} error={Boolean(discosError)}/>{!discosLoading && !discosError && discosMetadata?.available && discosMetadata.metadata && <><div className="metadata-grid"><div><small>MISSION</small><b>{discosMetadata.metadata.mission||'Not supplied by ESA'}</b></div><div><small>OBJECT TYPE</small><b>{discosMetadata.metadata.object_class||'Not supplied by ESA'}</b></div><div><small>MASS</small><b>{discosMetadata.metadata.mass_kg!=null?`${discosMetadata.metadata.mass_kg.toLocaleString()} kg`:'Not supplied by ESA'}</b></div><div><small>SHAPE</small><b>{discosMetadata.metadata.shape||'Not supplied by ESA'}</b></div><div className="metadata-wide"><small>DIMENSIONS</small><b>{formatDimensions(discosMetadata.metadata.dimensions_m)}</b></div>{discosMetadata.metadata.launch_epoch&&<div><small>LAUNCH</small><b>{new Date(discosMetadata.metadata.launch_epoch).toISOString().slice(0,10)}</b></div>}{discosMetadata.metadata.operators.length>0&&<div className="metadata-wide"><small>OPERATOR</small><b>{discosMetadata.metadata.operators.join(' · ')}</b></div>}</div><div className="metadata-credit"><a href="https://discosweb.esoc.esa.int/" target="_blank" rel="noreferrer">ESA DISCOSweb</a> · {discosMetadata.cache_stale?'cached · last successful refresh ':'updated '}{formatUtc(discosMetadata.fetched_at)}</div></>}</section>
          {selectedSatellite && <MissionSummary key={`${dataSource}:${selectedId}`} satelliteId={selectedId} dataSource={dataSource}/>}
          <section aria-labelledby="orbital-details-heading">
            <h2 id="orbital-details-heading" className="section-label details-label">Orbital details</h2>
            <dl className="metric-grid">
              <div className="metric"><dt>Inclination</dt><dd>{orbitalParameters ? `${orbitalParameters.inclination_deg.toFixed(2)}°` : '—'}</dd><dd>Orbit tilt relative to Earth’s equator.</dd></div>
              <div className="metric"><dt>Eccentricity</dt><dd>{orbitalParameters?.eccentricity?.toFixed(4) ?? '—'}</dd><dd>How elongated the orbit is. A circle has a value of 0.</dd></div>
              <div className="metric"><dt>Apogee</dt><dd>{orbitalParameters ? `${orbitalParameters.apogee_altitude_km.toFixed(0)} km` : '—'}</dd><dd>Estimated altitude at the farthest point.</dd></div>
              <div className="metric"><dt>Perigee</dt><dd>{orbitalParameters ? `${orbitalParameters.perigee_altitude_km.toFixed(0)} km` : '—'}</dd><dd>Estimated altitude at the closest point.</dd></div>
            </dl>
          </section>
        </>}</div>
        <div role="tabpanel" id="panel-images" aria-labelledby="tab-images" hidden={rightTab !== 'images'} tabIndex={0}>
          <section className="tle-card imagery-card">
            <div className="tle-heading"><span><Globe2 size={13}/> IMAGES</span><span className="data-source-tag">NASA · WIKIMEDIA</span></div>
            <p className="images-help">Browse spacecraft photos and imagery linked to this satellite or its mission.</p>
            <button className="load-images-button" onClick={loadImages} disabled={imagesLoading}><Globe2 size={14}/>{imagesLoading ? 'LOADING IMAGES…' : imagesRequested ? 'RELOAD IMAGES' : 'LOAD IMAGES'}</button>
            {imagesRequested && <div className="image-results">
              <div className="image-result">
                <strong>IMAGES OF THIS SPACECRAFT</strong>
                <StatusMessage message={imagesLoading ? 'Searching NASA and Wikimedia Commons…' : imagesError || (!satelliteImages?.spacecraft_photos.results.length ? satelliteImages?.spacecraft_photos.message || '' : '')} error={Boolean(imagesError)}/>
                {satelliteImages?.spacecraft_photos.results.map((photo) => <div className="image-entry" key={photo.image_url}>
                  <ImagePreview src={photo.image_url} alt={photo.title || 'Spacecraft photo'} href={photo.source_url}/>
                  <div className="imagery-caption">
                    <b>{photo.title}</b>
                    <span>{photo.date_created ? photo.date_created.slice(0,10) : 'Date not supplied'} · {photo.credit || photo.source}</span>
                    <span><a href={photo.source_url} target="_blank" rel="noreferrer">{photo.source}</a></span>
                  </div>
                </div>)}
              </div>
              <div className="image-result">
                <strong>IMAGES FROM THIS SATELLITE OR MISSION</strong>
                {satelliteImages?.satellite_imagery.direct_products.length ? satelliteImages.satellite_imagery.direct_products.map((product) => <div className="image-entry" key={`${product.layer_id}-${product.imagery_date}`}>
                  <ImagePreview src={product.image_url} alt={`${product.title} from ${product.platform}, ${product.imagery_date}`}/>
                  <div className="imagery-caption">
                    <b>{product.title}</b>
                    <span>Direct platform product · {product.platform} · {product.imagery_date}</span>
                    <span><a href={product.source_url} target="_blank" rel="noreferrer">{product.source}</a> · {product.layer_id}</span>
                    {product.note && <p>{product.note}</p>}
                  </div>
                </div>) : <>
                  <p className="mission-image-note">{satelliteImages?.satellite_imagery.message || satelliteImages?.satellite_imagery.fallback_message}</p>
                  {satelliteImages?.satellite_imagery.mission_fallback.length ? <>
                    <div className="mission-fallback-label">MISSION-RELATED IMAGES · NOT VERIFIED AS SATELLITE-CAPTURED</div>
                    {satelliteImages.satellite_imagery.mission_fallback.map((photo) => <div className="image-entry" key={photo.image_url}>
                      <ImagePreview src={photo.image_url} alt={photo.title || 'Mission-related image'} href={photo.source_url}/>
                      <div className="imagery-caption">
                        <b>{photo.title}</b>
                        <span>{photo.date_created ? photo.date_created.slice(0,10) : 'Date not supplied'} · {photo.credit || photo.source}</span>
                        <span><a href={photo.source_url} target="_blank" rel="noreferrer">{photo.source}</a></span>
                        {photo.note && <p>{photo.note}</p>}
                      </div>
                    </div>)}
                  </> : <StatusMessage message={imagesLoading ? 'Checking direct and mission imagery…' : satelliteImages?.satellite_imagery.fallback_message || 'No direct or mission-related imagery was found.'} error={Boolean(imagesError)}/>}
                </>}
              </div>
            </div>}
          </section>
        </div>
        <div role="tabpanel" id="panel-observation" aria-labelledby="tab-observation" hidden={rightTab !== 'observation'} tabIndex={0}>{rightTab === 'observation' && <>
          <div className="detail-top"><span className="eyebrow">OBSERVATION POINT</span></div><h2 className="tab-heading">Ground stations</h2><p className="tab-description">Choose an observer location to calculate when {selectedSatellite?.name??'the selected satellite'} rises above the horizon.</p>
          <button ref={mapPickButton} disabled={!globeReady} aria-pressed={pickingStationLocation} className={`map-pick-button ${pickingStationLocation?'active':''}`} onClick={()=>{const next=!pickingStationLocation;mapPickingRef.current=next;setPickingStationLocation(next);if(next)globeEl.current?.focus()}}><MapPin size={15}/>{pickingStationLocation?'CLICK THE GLOBE TO SET LOCATION':'PICK LOCATION ON MAP'}</button>
          <div className="position-card observer-card"><label className="station-label">ACTIVE STATION<select className="station-select" aria-label="Ground station" disabled={stationsLoading || groundStations.length === 0} value={groundStationId} onChange={(event)=>setGroundStationId(event.target.value?Number(event.target.value):'')}><option value="">{stationsLoading ? 'Loading observer locations…' : 'Choose an observer location'}</option>{groundStations.map((station)=><option key={station.id} value={station.id}>{station.name} · {station.latitude.toFixed(2)}°, {station.longitude.toFixed(2)}°</option>)}</select></label>
            <StatusMessage message={stationsLoading ? 'Loading observer locations…' : stationsError || (groundStations.length === 0 ? 'No observer locations saved.' : '')} error={Boolean(stationsError)}/>
            {groundStationId!==''&&(()=>{const station=groundStations.find((item)=>item.id===groundStationId);return station?<div className="station-summary"><MapPin size={15}/><span><strong>{station.name}</strong><small>{station.latitude.toFixed(4)}°, {station.longitude.toFixed(4)}° · min elevation {station.min_elevation_deg}°</small></span><button className="station-delete" type="button" aria-label={`Delete ${station.name}`} title="Delete station" onClick={()=>deleteGroundStation(station.id)}><Trash2 size={15}/></button></div>:null})()}
            <button className="station-add" onClick={()=>setShowStationForm(!showStationForm)}><LocateFixed size={13}/>{showStationForm?'CANCEL':'ADD GROUND STATION'}</button>
          </div>
          {showStationForm&&<form className="station-form" onSubmit={saveGroundStation}><label>Station name<input ref={stationNameInput} required maxLength={80} value={stationName} onChange={(event)=>setStationName(event.target.value)} placeholder="Home observer"/></label><div className="station-coordinates"><label>Latitude<input required type="number" min="-90" max="90" step="any" value={stationLatitude} onChange={(event)=>setStationLatitude(event.target.value)} placeholder="47.3769"/></label><label>Longitude<input required type="number" min="-180" max="180" step="any" value={stationLongitude} onChange={(event)=>setStationLongitude(event.target.value)} placeholder="8.5417"/></label></div><button type="submit">SAVE STATION</button><StatusMessage message={stationActionError} error={Boolean(stationActionError)}/></form>}
          <div className="next-pass pass-panel">
            <div className="pass-icon"><Radio size={16}/></div>
            <div className="pass-content">
              <div className="pass-heading"><small>UPCOMING VISIBLE PASSES</small>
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
          <div className="detail-top"><span className="eyebrow">ABOUT SAT-ORBIT</span></div><h2 className="tab-heading">Predicted positions, clearly explained</h2><p className="tab-description">Satellite locations shown here are orbital predictions, not live GPS telemetry.</p>
          <section className="tle-card">
            <div className="tle-heading">
              <span><Layers3 size={14}/> ORBITAL ELEMENTS</span>
              {orbitalElements && <span className={`tle-age ${orbitalElements.tle_stale ? 'stale' : ''}`}>
                {orbitalElements.tle_stale ? 'STALE · ' : ''}AGE {orbitalElements.tle_age_hours.toFixed(1)} H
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
              {orbitalElements.is_demo ? 'SATNOGS SAMPLE' : 'CELESTRAK'} <i/> SGP4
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
      <div className="time-info"><Activity size={16}/><span>SIM TIME</span><button className="time-step" title="Back one minute" onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()-60_000));setIsPlaying(false)}}><SkipBack size={12}/></button><button className="playback-toggle" title={isPlaying?'Pause':'Resume'} aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'} onClick={()=>{if(isPlaying)setSimulationTime(currentAnimationTime());setIsPlaying(!isPlaying)}}>{isPlaying?<Pause size={13}/>:<Play size={13}/>}</button><button className="time-step" title="Forward one minute" onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()+60_000));setIsPlaying(false)}}><SkipForward size={12}/></button>
        <select className="speed-select" aria-label="Simulation speed" value={speed} onChange={(event) => {
          const nextSpeed = simulationSpeeds[event.currentTarget.selectedIndex]
          if (nextSpeed === undefined) return
          setSimulationTime(currentAnimationTime())
          setSpeed(nextSpeed)
        }}>
          {simulationSpeeds.map((value) => <option key={value} value={value}>{value}×</option>)}
        </select>
      </div>
      <div className="timeline-track"><span className="tick-label start">− 30 MIN</span><div className="track-line"><i/><i/><i/><i/><i/><i/><i/><i/><i/><div className="time-marker" style={{left:`${markerPercent}%`}}><span/></div></div>
        <input className="timeline-slider" aria-label={scrubberAnchor === null
          ? 'Simulation time within 30 minutes of now'
          : 'Simulation time within 30 minutes of the chosen time'}
          type="range" min={-1800} max={1800} step={30} value={sliderOffset} onChange={(event) => {
            setSimulationTime(new Date((scrubberAnchor ?? Date.now()) + Number(event.target.value) * 1000))
            setIsPlaying(false)
          }}/>
        <span className="tick-label end">+ 30 MIN</span>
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
    }}><header><div><span className="eyebrow">PREFERENCES</span><h2 id="settings-title">Settings</h2></div><button className="icon-button" aria-label="Close settings" onClick={() => settingsDialog.current?.close()}><X size={17}/></button></header><div className="settings-options">
      <label><span><strong>Dark basemap</strong><small>Use a dark map when satellite imagery is off.</small></span><input type="checkbox" checked={darkBasemap} onChange={(event)=>setDarkBasemap(event.target.checked)}/></label>
      <label><span><strong>Satellite imagery</strong><small>Use the ArcGIS World Imagery basemap.</small></span><input type="checkbox" checked={showSatelliteImagery} onChange={(event)=>setShowSatelliteImagery(event.target.checked)}/></label>
      <label><span><strong>Country labels</strong><small>Show country names and borders on the map.</small></span><input type="checkbox" checked={showCountryLabels} onChange={(event)=>setShowCountryLabels(event.target.checked)}/></label>
      <label><span><strong>Star background</strong><small>Available in 3D; fades out in 2D.</small></span><input type="checkbox" checked={showStars} onChange={(event)=>setShowStars(event.target.checked)}/></label>
      <label><span><strong>Sun</strong><small>Show the Cesium Sun object in 3D.</small></span><input type="checkbox" checked={showSun} onChange={(event)=>setShowSun(event.target.checked)}/></label>
      <label><span><strong>Moon</strong><small>Show the Cesium Moon object in 3D.</small></span><input type="checkbox" checked={showMoon} onChange={(event)=>setShowMoon(event.target.checked)}/></label>
    </div>
      <StatusMessage message={showSatelliteImagery ? imageryError || (!imageryReady || tilesLoading ? 'Loading satellite imagery…' : '') : undefined} error={showSatelliteImagery && Boolean(imageryError)}/>
      <StatusMessage message={showCountryLabels ? countryLabelsError || (!countryLabelsReady ? 'Loading country labels…' : '') : undefined} error={showCountryLabels && Boolean(countryLabelsError)}/>
    </dialog>
  </main>
}
