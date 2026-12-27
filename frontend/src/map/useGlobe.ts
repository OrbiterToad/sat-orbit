import { useCallback, useEffect, useRef, useState } from 'react'
import { ArcGisMapServerImageryProvider, buildModuleUrl, Cartesian2, Cartesian3, Color, Credit, ImageryLayer, Ion, Moon, Rectangle, SceneMode, ScreenSpaceEventHandler, ScreenSpaceEventType, Sun, TileMapServiceImageryProvider, UrlTemplateImageryProvider, Viewer } from 'cesium'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import { API } from '../api'
import { FarCamera, preloadEarthOrientation } from '../lagrange'
import type { DeepSpaceScene, LagrangeScene } from '../far/farScenes'
import { sharpenGlobe } from './sharpness'
import { frameVisibleMap } from './globeFraming'
import { guardZoom } from './zoomGuard'
import { installStarSkyBox } from './starSkyBox'
import { StarLabels } from './starLabels'
import type { DisplaySettings } from '../settings/useDisplaySettings'

const cartoKeyStorage = 'sat-orbit.carto-key'
/** How long a first visit waits for the backend before drawing Earth with the bundled tiles. */
const cartoKeyWaitMs = 2500

function fetchCartoKey() {
  return fetch(`${API}/map/config`)
    .then(async (response) => {
      if (!response.ok) return undefined
      const config = await response.json() as { carto_api_key: string }
      const key = config.carto_api_key.trim()
      try {
        if (key) localStorage.setItem(cartoKeyStorage, key)
        else localStorage.removeItem(cartoKeyStorage)
      } catch {
        // The key is only remembered to speed up the next visit.
      }
      return key
    })
    .catch(() => undefined)
}

/** Low-detail imagery that ships with the site and, unlike the online maps, reaches both poles. */
function loadNaturalEarth() {
  return TileMapServiceImageryProvider.fromUrl(buildModuleUrl('Assets/Textures/NaturalEarthII'), {
    credit: new Credit('Natural Earth', true),
  })
}

/**
 * The basemap key. Earth must not wait for a sleeping backend: a key saved on an earlier visit is
 * used at once (and refreshed in the background), and a first visit falls back to the bundled
 * tiles if the backend hasn't answered within a few seconds.
 */
async function loadCartoKey() {
  const builtIn = import.meta.env.VITE_CARTO_API_KEY?.trim()
  if (builtIn) return builtIn
  const fresh = fetchCartoKey()
  let saved: string | null = null
  try {
    saved = localStorage.getItem(cartoKeyStorage)
  } catch {
    // Storage blocked: wait for the backend as below.
  }
  if (saved) return saved
  const timeout = new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), cartoKeyWaitMs))
  return await Promise.race([fresh, timeout])
}

function createCartoBasemap(style: 'light' | 'dark', key: string) {
  return new UrlTemplateImageryProvider({
    url: `https://basemaps.cartocdn.com/rastertiles/${style}_nolabels/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`,
    credit: new Credit('© OpenStreetMap contributors, © CARTO', true),
  })
}

export const homeView = () => Cartesian3.fromDegrees(18, 22, 23_000_000)

/** A globe that lost its graphics starts again by itself, but not over and over. */
const MAX_RESTARTS = 3
const RESTART_WINDOW_MS = 120_000
const RESTART_DELAY_MS = 1000
const FAR_SCENES_RETRY_MS = 10_000

type GlobeOptions = {
  settings: DisplaySettings
  use2D: boolean
  reducedMotion: boolean
  /** A left click on the globe canvas that didn't land on a named star. */
  onClick: (viewer: Viewer, position: Cartesian2) => void
  /** While true (picking an observer location), clicks never open star details. */
  isPickingLocation: () => boolean
  /** The globe failed to start or stopped rendering. */
  onFailure: () => void
}

/**
 * Creates the Cesium viewer with its basemaps, imagery layers and the far-space scenes,
 * keeps the display settings applied, and tracks globe and map imagery failures.
 */
export function useGlobe({ settings, use2D, reducedMotion, onClick, isPickingLocation, onFailure }: GlobeOptions) {
  const { showStars, showStarNames, showSun, showMoon, showCountryLabels, darkBasemap, showSatelliteImagery } = settings
  const handlers = useRef({ onClick, isPickingLocation, onFailure })
  handlers.current = { onClick, isPickingLocation, onFailure }
  /** Index into REFERENCE_STARS of the star whose details are open. */
  const [selectedStar, setSelectedStar] = useState<number | null>(null)
  const contextPress = useRef(false)
  /** What a click does when the current press started on the selected object's marker. */
  const markerPress = useRef<(() => void) | null>(null)
  const globeEl = useRef<HTMLDivElement>(null)
  const retryGlobeButton = useRef<HTMLButtonElement>(null)
  const restoreGlobeFocus = useRef(false)
  const viewerRef = useRef<Viewer | null>(null)
  const basemapLayersRef = useRef<{ light: ImageryLayer; dark: ImageryLayer; poles: ImageryLayer[] } | null>(null)
  const satelliteLayerRef = useRef<ImageryLayer | null>(null)
  const countryLabelsLayerRef = useRef<ImageryLayer | null>(null)
  const showCountryLabelsRef = useRef(showCountryLabels)
  const farCameraRef = useRef<FarCamera | null>(null)
  const lagrangeSceneRef = useRef<LagrangeScene | null>(null)
  const deepSceneRef = useRef<DeepSpaceScene | null>(null)
  const starLabelsRef = useRef<StarLabels | null>(null)
  const [countryLabelsError, setCountryLabelsError] = useState('')
  const [countryLabelsReady, setCountryLabelsReady] = useState(false)
  const [globeAttempt, setGlobeAttempt] = useState(0)
  const [globeReady, setGlobeReady] = useState(false)
  const [globeError, setGlobeError] = useState('')
  /** The globe failed in a way that a fresh start fixes, and is about to get one without being asked. */
  const [globeRestarting, setGlobeRestarting] = useState(false)
  const restartTimes = useRef<number[]>([])
  const [imageryError, setImageryError] = useState('')
  const [imageryReady, setImageryReady] = useState(false)
  const [basemapReady, setBasemapReady] = useState(false)
  const [basemapError, setBasemapError] = useState('')
  const [tilesLoading, setTilesLoading] = useState(false)
  // The far views' scenes (and the planet textures they use) load the first time a far view is needed.
  const [farScenesWanted, setFarScenesWanted] = useState(false)
  const [farScenesReady, setFarScenesReady] = useState(false)
  const [farScenesFailed, setFarScenesFailed] = useState(false)
  const [farScenesAttempt, setFarScenesAttempt] = useState(0)
  const loadFarScenes = useCallback(() => setFarScenesWanted(true), [])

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
      setGlobeRestarting(false)
      setGlobeError('The globe could not start. WebGL may be unavailable in this browser.')
      handlers.current.onFailure()
      return
    }

    const failGlobe = (message: string, restarting = false) => {
      viewer.useDefaultRenderLoop = false
      if (!restarting) handlers.current.onFailure()
      setGlobeRestarting(restarting)
      setGlobeReady(false)
      setGlobeError(message)
    }
    // Phones take the graphics away from pages in the background, so start again unless it keeps happening.
    const onContextLost = () => {
      const now = Date.now()
      restartTimes.current = restartTimes.current.filter((time) => now - time < RESTART_WINDOW_MS)
      if (restartTimes.current.length >= MAX_RESTARTS) return failGlobe('The globe lost its WebGL connection.')
      restartTimes.current.push(now)
      failGlobe('Restarting the globe…', true)
    }
    const stopSharpening = sharpenGlobe(viewer)
    const stopFraming = frameVisibleMap(viewer.scene)
    const stopGuarding = guardZoom(viewer.scene)
    const canvas = viewer.scene.canvas
    canvas.addEventListener('webglcontextlost', onContextLost)
    const stopWatchingRender = viewer.scene.renderError.addEventListener(() => failGlobe('The globe stopped rendering.'))

    const basemaps = loadCartoKey().then(async (key) => {
      if (key) {
        return { light: createCartoBasemap('light', key), dark: createCartoBasemap('dark', key), darkBrightness: 1 }
      }
      const provider = await loadNaturalEarth()
      return { light: provider, dark: provider, darkBrightness: 0.5 }
    })
    const light = ImageryLayer.fromProviderAsync(basemaps.then((layers) => layers.light))
    const dark: ImageryLayer = ImageryLayer.fromProviderAsync(basemaps.then((layers) => {
      if (!dark.isDestroyed()) dark.brightness = layers.darkBrightness
      return layers.dark
    }), { show: false })
    viewer.imageryLayers.add(light)
    viewer.imageryLayers.add(dark)
    // Satellite tiles stop at 85° north and south, and Cesium smears the lowest layer's edge on to the poles as stripes.
    // Lying underneath, these layers fill the poles instead, tinted to match the satellite sea in the north and ice in the south.
    const naturalEarth = loadNaturalEarth()
    const poles = [
      ImageryLayer.fromProviderAsync(naturalEarth, {
        show: false, gamma: 0.5, brightness: 1.45, hue: 0.2, saturation: 0.8, rectangle: Rectangle.fromDegrees(-180, 80, 180, 90),
      }),
      ImageryLayer.fromProviderAsync(naturalEarth, {
        show: false, brightness: 1.15, saturation: 0.3, rectangle: Rectangle.fromDegrees(-180, -90, 180, -80),
      }),
    ]
    for (const layer of poles) viewer.imageryLayers.add(layer)
    basemapLayersRef.current = { light, dark, poles }
    viewer.scene.backgroundColor = Color.fromCssColorString('#070b12')
    viewer.scene.globe.baseColor = Color.fromCssColorString('#111b29')
    viewer.scene.globe.showGroundAtmosphere = false
    viewer.scene.globe.enableLighting = true
    const removeStarSkyBox = installStarSkyBox(viewer.scene)
    starLabelsRef.current = new StarLabels(viewer.scene)
    viewer.scene.sun = new Sun()
    viewer.scene.moon = new Moon()
    viewer.camera.setView({ destination: homeView() })
    // Keep L1/L2 (~1.5 million km) and Voyager (~170 AU, ~2.6e13 m) inside the view frustum.
    viewer.camera.frustum.far = 5e14
    preloadEarthOrientation(viewer.scene)
    farCameraRef.current = new FarCamera(viewer.camera)
    if (use2D) viewer.scene.morphTo2D(0)
    const clickHandler = new ScreenSpaceEventHandler(viewer.scene.canvas)
    clickHandler.setInputAction((event: ScreenSpaceEventHandler.PositionedEvent) => {
      if (contextPress.current) return
      if (markerPress.current && !handlers.current.isPickingLocation()) return markerPress.current()
      const star = handlers.current.isPickingLocation() ? null : starLabelsRef.current?.starAt(event.position) ?? null
      if (star !== null) {
        setSelectedStar(star)
        return
      }
      handlers.current.onClick(viewer, event.position)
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
      stopSharpening()
      stopFraming()
      stopGuarding()
      stopWatchingTiles()
      stopWatchingRender()
      canvas.removeEventListener('webglcontextlost', onContextLost)
      for (const remove of removeErrorListeners) remove()
      clickHandler.destroy()
      removeStarSkyBox()
      starLabelsRef.current?.destroy()
      starLabelsRef.current = null
      lagrangeSceneRef.current?.destroy()
      lagrangeSceneRef.current = null
      deepSceneRef.current?.destroy()
      deepSceneRef.current = null
      setFarScenesReady(false)
      farCameraRef.current = null
      viewer.destroy()
      viewerRef.current = null
      basemapLayersRef.current = null
      satelliteLayerRef.current = null
      countryLabelsLayerRef.current = null
    }
    // The viewer is rebuilt only on a retry; the initial 2D mode is read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globeAttempt, globeError])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!farScenesWanted || !globeReady || !viewer || lagrangeSceneRef.current) return
    let cancelled = false
    import('../far/farScenes').then(({ LagrangeScene, DeepSpaceScene }) => {
      if (cancelled || viewer.isDestroyed()) return
      lagrangeSceneRef.current = new LagrangeScene(viewer.scene)
      deepSceneRef.current = new DeepSpaceScene(viewer.scene)
      setFarScenesReady(true)
      setFarScenesFailed(false)
      viewer.scene.requestRender()
    }).catch(() => {
      // Offline or a stale deploy: the effect below asks again.
      if (!cancelled) setFarScenesFailed(true)
    })
    return () => { cancelled = true }
  }, [farScenesWanted, farScenesAttempt, globeReady, globeAttempt])

  useEffect(() => {
    if (!farScenesFailed) return
    const again = () => setFarScenesAttempt((attempt) => attempt + 1)
    const timer = window.setInterval(again, FAR_SCENES_RETRY_MS)
    window.addEventListener('online', again)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', again)
    }
  }, [farScenesFailed])

  useEffect(() => {
    const scene = viewerRef.current?.scene
    if (!scene) return
    if (scene.skyBox) scene.skyBox.show = showStars
    if (starLabelsRef.current) starLabelsRef.current.show = showStars && showStarNames
    if (!showStars || !showStarNames) setSelectedStar(null)
    if (scene.sun) scene.sun.show = showSun
    if (scene.moon) scene.moon.show = showMoon
    scene.requestRender()
  }, [showStars, showStarNames, showSun, showMoon, globeAttempt])

  useEffect(() => {
    if (starLabelsRef.current) starLabelsRef.current.highlight = selectedStar
  }, [selectedStar, globeAttempt])

  // Star rings only show in 3D.
  useEffect(() => { if (use2D) setSelectedStar(null) }, [use2D])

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
      for (const pole of basemap.poles) pole.show = satelliteImageryVisible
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
    if (!viewer || !reducedMotion) return
    const controls = viewer.scene.screenSpaceCameraController
    const { inertiaSpin, inertiaTranslate, inertiaZoom } = controls
    controls.inertiaSpin = controls.inertiaTranslate = controls.inertiaZoom = 0
    return () => {
      if (!viewer.isDestroyed()) Object.assign(controls, { inertiaSpin, inertiaTranslate, inertiaZoom })
    }
  }, [reducedMotion, globeAttempt])

  /** Rebuilds the viewer and its imagery after a failure. */
  const retryGlobe = (restoreFocus = true) => {
    restoreGlobeFocus.current = restoreFocus
    setGlobeRestarting(false)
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

  useEffect(() => {
    if (!globeRestarting) return
    // A page in the background would only lose its graphics again, so wait until it is looked at.
    const restart = () => { if (!document.hidden) retryGlobe(false) }
    const timer = window.setTimeout(restart, RESTART_DELAY_MS)
    document.addEventListener('visibilitychange', restart)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', restart)
    }
    // retryGlobe only calls state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globeRestarting])

  const usingSatelliteImagery = showSatelliteImagery && imageryReady
  const imageryProblem = (showSatelliteImagery ? imageryError : '') || (usingSatelliteImagery ? '' : basemapError)
  return {
    contextPress, markerPress, starLabelsRef, globeEl, retryGlobeButton, viewerRef, farCameraRef, lagrangeSceneRef, deepSceneRef, farScenesReady, farScenesFailed, loadFarScenes,
    farScenesLoading: farScenesWanted && !farScenesReady,
    globeAttempt, globeReady, globeError, globeRestarting, retryGlobe, selectedStar, setSelectedStar,
    imageryError, imageryReady, tilesLoading, countryLabelsError, countryLabelsReady,
    mapError: imageryProblem || (showCountryLabels ? countryLabelsError : ''),
    mapLoading: !imageryProblem && (tilesLoading || (showSatelliteImagery ? !imageryReady : !basemapReady)),
  }
}

export type Globe = ReturnType<typeof useGlobe>
