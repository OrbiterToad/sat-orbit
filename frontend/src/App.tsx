import { ObserveView } from './observation/ObserveView'
import { usePlanner } from './observation/usePlanner'
import { previewViews, readView, type View } from './navigation/view'
import { ViewNavigation } from './navigation/ViewNavigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadPreferences, savePreferences } from './preferences'
import { SatelliteCatalogue } from './SatelliteCatalogue'
import { readSatelliteLink } from './SatelliteShare'
import { useSelectionHistory } from './useSelectionHistory'
import { BrokenLinkNotice, useBrokenLink } from './BrokenLinkNotice'
import { StartupStatus, type StartupStep } from './StartupStatus'
import { farFailed, farLoading } from './far/farLoading'
import { MapActivity, mapActivity } from './MapActivity'
import { SelectionLoading, farLoadingSteps, satelliteLoadingSteps } from './SelectionLoading'
import { startupLoadingSteps, startupViewName } from './startupSteps'
import { loadLastSelection, saveLastSelection, useServerWakeUp } from './startup'
import { featuredSatellites, satelliteDisplayName } from './satelliteSearch'
import { tidyName } from './nameCasing'
import { isDeepTarget, isLagrangeTarget, type FarTarget } from './lagrange'
import { PlacesDialog } from './places/PlacesDialog'
import { SPACE_STATION_ID, type Place } from './places/places'
import { usePlaces } from './places/usePlaces'
import { StatusMessage } from './SpacecraftInfo'
import { TopBar } from './TopBar'
import { buildBodyRows, buildFarRows, type FarRow } from './catalogue/farRows'
import { useSimulationClock } from './timeline/useSimulationClock'
import { Timeline } from './timeline/Timeline'
import { useCesiumClock } from './timeline/useCesiumClock'
import { useDisplaySettings } from './settings/useDisplaySettings'
import { useUsageCounts } from './usage/usageCounts'
import { SettingsPanel } from './settings/SettingsPanel'
import { useGlobe } from './map/useGlobe'
import { useGlobeDrag } from './map/useGlobeDrag'
import { useRenderPacing } from './map/renderPacing'
import { fitOrbitView, flyToSatellite, useFollowCamera, useOrbitPath, useSpacecraftMarker } from './map/mapLayers'
import { useStationMarkers } from './map/stationMarkers'
import { MAX_DOT_SPEED, useCatalogueDots } from './map/catalogueDots'
import { handleMapKeys } from './map/mapKeys'
import { MapOverlay } from './map/MapOverlay'
import { StarDetails, StarHeader } from './panels/StarDetails'
import { REFERENCE_STARS } from './map/starCatalogue'
import { isPhoneLayout } from './mobile/phoneLayout'
import { useCatalogue } from './data/useCatalogue'
import { useDiscosMetadata } from './data/useDiscosMetadata'
import { useSatelliteImages } from './data/useSatelliteImages'
import { useSatelliteTracking } from './data/useSatelliteTracking'
import { usePageVisible } from './data/usePageVisible'
import { useGroundStations } from './observation/useGroundStations'
import { useLagrangeData } from './far/useLagrangeData'
import { useDeepSpaceData } from './far/useDeepSpaceData'
import { describeFarSelection, pickFarTarget, useFarView } from './far/useFarView'
import { useLoadFailure } from './newRelease'
import { useCloseUp } from './closeup/useCloseUp'
import { useFarDots } from './far/useFarDots'
import { selectedFarDetail } from './far/farRowDetail'
import { siteById } from './far/surfaceSites'
import { planetName } from './far/planetBodies'
import { DetailsPanel, type DetailTab, type SelectedSatellite } from './panels/DetailsPanel'
import { ObjectHeader } from './panels/ObjectHeader'
import { ObjectTab } from './panels/ObjectTab'
import { ImagesTab } from './panels/ImagesTab'
import { ObservationTab } from './panels/ObservationTab'
import { PassAlertToasts } from './observation/PassAlerts'
import { farPassesNote } from './panels/FarSource'
import { AboutTab } from './panels/AboutTab'
import { useMobileSheet } from './mobile/useMobileSheet'
import { MobileSheetBar, sheetSummary } from './mobile/MobileSheetBar'
import { PickAnnouncer } from './a11y/PickAnnouncer'
import { useKeepFocus } from './a11y/useKeepFocus'
import { selectedIconKind } from './catalogue/CatalogueIcon'

const bodyRows = buildBodyRows()

/** The catalogue or quick-switch row for something beyond Earth orbit; views such as L1 have none. */
const farRowOf = (target: FarTarget, rows: FarRow[]) =>
  [...rows, ...bodyRows].find((row) => JSON.stringify(row.far.target) === JSON.stringify(target))

export default function App() {
  const [initialPreferences] = useState(loadPreferences)
  const switcherTrigger = useRef<HTMLButtonElement>(null)
  const [view, setView] = useState(readView)
  const observing = view === 'observe'
  const [sharedSatellite] = useState(readSatelliteLink)
  const [lastSelection] = useState(loadLastSelection)
  const server = useServerWakeUp()
  const serverEpoch = server.epoch
  // Requests that fail while the server wakes up run again once it answers, so they read as still loading.
  const serverWaiting = server.state === 'checking' || server.state === 'waking'
  const [startupDismissed, setStartupDismissed] = useState(false)
  const [pickCardShown, setPickCardShown] = useState(false)
  const [startupSlow, setStartupSlow] = useState(false)
  const preferredSource = useRef(initialPreferences.dataSource)
  const clock = useSimulationClock({
    initialEnabled: initialPreferences.timeSimulation, initialTime: sharedSatellite?.time, initialSpeed: initialPreferences.simulationSpeed,
  })
  const { simulationTime, reducedMotion, frameTimestamp, currentAnimationTime } = clock
  const [selectedId, setSelectedId] = useState(sharedSatellite?.id ?? initialPreferences.selectedId)
  const [dataSource, setDataSource] = useState(sharedSatellite?.source ?? initialPreferences.dataSource)
  const [favoriteIds, setFavoriteIds] = useState(initialPreferences.favoriteIds)
  const [recentIds, setRecentIds] = useState(initialPreferences.recentIds)
  const [follow, setFollow] = useState(initialPreferences.follow)
  // Moving the map by hand pauses Follow until another object is picked or Follow is pressed again.
  const [followPaused, setFollowPaused] = useState(false)
  const following = follow && !followPaused
  const [showGroundTrack, setShowGroundTrack] = useState(initialPreferences.showGroundTrack)
  const [use2D, setUse2D] = useState(initialPreferences.use2D)
  const settings = useDisplaySettings(initialPreferences)
  const [rightTab, setRightTab] = useState<DetailTab>('object')
  const [globeOnly, setGlobeOnly] = useState(false)
  const [dotIds, setDotIds] = useState<number[]>([])
  const sheet = useMobileSheet()
  const { mobilePanel, setMobilePanel } = sheet
  const [farTarget, setFarTarget] = useState<FarTarget | null>(() => sharedSatellite?.far ?? null)
  const [farFlight, setFarFlight] = useState(0)
  const farTargetRef = useRef<FarTarget | null>(null)
  farTargetRef.current = farTarget
  // Images follow the selected spacecraft beyond Earth orbit; Lagrange-point and planet views keep the Earth satellite's.
  const farImageId = farTarget?.kind === 'spacecraft' || farTarget?.kind === 'deep' ? farTarget.id : null

  const catalogue = useCatalogue({ dataSource, serverEpoch, serverWaiting, fallbackId: initialPreferences.selectedId, setSelectedId })
  const { satellites, catalogLoading, catalogError } = catalogue
  const stations = useGroundStations({ initialStationId: initialPreferences.groundStationId })
  const planner = usePlanner({ observing, selectedId, farTarget, satellites, stations, clock, dataSource,
    tabOpen: rightTab === 'observation', restoreFar: setFarTarget })
  const { open: plannerOpen, passes, filters: passFilters, target: observeTarget, at: passTime } = planner
  const discos = useDiscosMetadata(selectedId, serverEpoch, serverWaiting)
  // Landing sites, planets and moons search photos by name; spacecraft by their own id.
  const imageSiteName = farTarget?.kind === 'site' ? siteById(farTarget.site)?.name ?? null
    : farTarget?.kind === 'planet' ? planetName(farTarget.planet) : null
  const imagesAvailable = !farTarget || farImageId != null || imageSiteName != null
  const images = useSatelliteImages({ selectedId, dataSource, farImageId, siteName: imageSiteName, imageryDate: clock.imageryDate, active: rightTab === 'images' && imagesAvailable })
  const globe = useGlobe({
    settings, use2D, reducedMotion,
    onClick: (viewer, position) => {
      // The Sun-centred view reached by zooming out from Earth has no far target yet, but its spacecraft
      // and planets are just as clickable.
      if ((farTargetRef.current || globe.farCameraRef.current?.engaged) && !stations.mapPickingRef.current) {
        const target = pickFarTarget(viewer, position)
        if (target) setFarTarget(target)
        return
      }
      const dotId = stations.mapPickingRef.current ? null : dots.pick(position)
      if (dotId !== null) return selectSatellite(dotId)
      stations.pickStation(viewer, position)
    },
    isPickingLocation: () => stations.mapPickingRef.current,
    onFailure: () => {
      stations.setPicking(false)
      setGlobeOnly(false)
    },
  })
  const { globeEl, globeReady, globeError, selectedStar, setSelectedStar } = globe
  const followFlying = useRef(false)
  useRenderPacing(globe, { isPlaying: clock.isPlaying, speed: clock.speed, reducedMotion }, followFlying)
  useStationMarkers(globe, stations.groundStations, stations.groundStationId, farTarget)
  const dots = useCatalogueDots(globe, { ids: dotIds.filter((id) => id > 0), satellites, show: settings.showCatalogueDots, selectedId, dataSource, serverEpoch,
    speed: clock.speed, currentAnimationTimestamp: frameTimestamp, farTargetRef })
  const pageVisible = usePageVisible()
  const tracking = useSatelliteTracking({
    selectedId, dataSource, lastSelection, serverEpoch, serverWaiting, simulationTime, timeBucket: clock.timeBucket, speed: clock.speed, currentAnimationTimestamp: frameTimestamp,
    hidden: !pageVisible, farView: Boolean(farTarget),
  })
  const { position, positionError, noPosition, orbitTrack, orbitError, orbitKey } = tracking
  useOrbitPath(globe, orbitTrack, orbitKey, showGroundTrack, frameTimestamp, farTargetRef)
  const closeUp = useCloseUp(globe, { selectedId, bus: discos.discosMetadata?.build?.bus, farTarget, farTargetRef, following, followFlyingRef: followFlying,
    pickingRef: stations.mapPickingRef, satellitePositionAt: tracking.satellitePositionAt, currentAnimationTimestamp: frameTimestamp })
  const { release: releaseCloseUp, turning: turningCloseUp } = closeUp
  const pauseFollow = useCallback(() => {
    releaseCloseUp()
    setFollowPaused(true)
  }, [releaseCloseUp])
  const flyToFollowed = useFollowCamera(globe, { follow: following, selectedId, reducedMotion, farTargetRef, satellitePositionAt: tracking.satellitePositionAt, flyingRef: followFlying, closeUp })
  // Close to a satellite's 3D model, dragging turns the view around it and Follow stays on.
  const onDrag = useCallback(() => { if (!turningCloseUp()) pauseFollow() }, [turningCloseUp, pauseFollow])
  useGlobeDrag(globe, onDrag)
  useEffect(() => { setFollowPaused(false) }, [selectedId, farTarget])
  const marker = useSpacecraftMarker(globe, tracking.satellitePositionAt, frameTimestamp, farTargetRef, closeUp.viewRef)
  const lagrange = useLagrangeData(serverEpoch, farTarget, simulationTime)
  const deep = useDeepSpaceData(serverEpoch, farTarget, simulationTime, settings.showDwarfPlanets, clock.isPlaying ? clock.speed : 0)
  useCesiumClock(globe, clock.startFrame)
  const farDots = useFarDots({ show: settings.showCatalogueDots, ids: dotIds, farTarget, lagrange, deep })
  /** The target, if any, that the next flight goes right up to, close enough to see its 3D model. */
  const [closeTarget, setCloseTarget] = useState<FarTarget | null>(null)
  const flyAgain = useCallback((closeTo: FarTarget | null = null) => {
    setCloseTarget(closeTo)
    setFarFlight((value) => value + 1)
  }, [])
  const { autoInertial, goHome } = useFarView({
    globe, modelViewRef: closeUp.viewRef, arriveClose: closeTarget !== null && closeTarget === farTarget, farTarget, farTargetRef, farFlight, orbitReachKm: 6378 + (satellites.find((satellite) => satellite.id === selectedId)?.apogee_km ?? 0), setFarTarget, setUse2D, reducedMotion, currentAnimationTimestamp: frameTimestamp, satellitePositionAt: tracking.satellitePositionAt,
    lagrange, deep, ...farDots, showHalos: settings.showHalos, showPlanetOrbits: settings.showPlanetOrbits, showDwarfPlanets: settings.showDwarfPlanets, showMoon: settings.showMoon,
  })
  const viewLoadFailed = useLoadFailure(globe.farScenesFailed, Boolean(farTarget), clock.timeLinkParam)
  const far = describeFarSelection(farTarget, lagrange, deep, simulationTime)
  const brokenLink = useBrokenLink({ linkedId: sharedSatellite?.id, linkedFar: sharedSatellite?.far ?? null, satellites, catalogLoading,
    lagrangeList: lagrange.lagrangeList, deepList: deep.deepList, setFarTarget })

  useEffect(() => {
    savePreferences({
      selectedId, favoriteIds, recentIds, dataSource: preferredSource.current, follow, showGroundTrack,
      showStars: settings.showStars, showStarNames: settings.showStarNames, showCountryLabels: settings.showCountryLabels,
      darkBasemap: settings.darkBasemap, showSatelliteImagery: settings.showSatelliteImagery, use2D,
      showHalos: settings.showHalos, showPlanetOrbits: settings.showPlanetOrbits, showDwarfPlanets: settings.showDwarfPlanets, catalogueDotsOn: settings.showCatalogueDots,
      timeSimulation: clock.enabled, simulationSpeed: clock.speed,
      groundStationId: stations.activeGroundStation ?? initialPreferences.groundStationId,
    })
  }, [selectedId, favoriteIds, recentIds, dataSource, follow, showGroundTrack, settings.showStars, settings.showStarNames,
    settings.showCountryLabels, settings.darkBasemap, settings.showSatelliteImagery, use2D, settings.showHalos, settings.showPlanetOrbits, settings.showDwarfPlanets,
    settings.showCatalogueDots, clock.enabled, clock.speed, stations.activeGroundStation, initialPreferences])

  const selectSatellite = useCallback((id: number) => {
    const fromMobileCatalogue = isPhoneLayout() &&
      document.activeElement?.closest('#satellite-catalogue')
    // Also when the satellite behind an open star card is picked again, which changes nothing else.
    setSelectedStar(null)
    setFarTarget(null)
    setFollowPaused(false)
    setSelectedId(id)
    setMobilePanel(null)
    if (fromMobileCatalogue) requestAnimationFrame(() => globeEl.current?.focus({ preventScroll: true }))
  }, [setSelectedStar, globeEl])

  const { setSize: setSheetSize } = sheet
  const openFullSheet = useCallback(() => { if (isPhoneLayout()) setSheetSize('full') }, [setSheetSize])
  /** Picking the view that is already open flies back to it, after zooming or turning away. */
  const flyTo = useCallback((target: FarTarget | null) => {
    if (target && JSON.stringify(target) === JSON.stringify(farTargetRef.current)) flyAgain()
    setFarTarget(target)
  }, [flyAgain])
  const selectFar = useCallback((target: FarTarget) => { flyTo(target); setRightTab('object'); setMobilePanel(null) }, [flyTo, setMobilePanel])
  const switcherFarRows = useMemo(() => buildFarRows(lagrange.lagrangeList, deep.deepList), [lagrange.lagrangeList, deep.deepList])

  const toggleFavorite = useCallback((id: number) => {
    setFavoriteIds((saved) => saved.includes(id) ? saved.filter((item) => item !== id) : [...saved, id])
  }, [])

  useEffect(() => {
    if (mobilePanel) document.getElementById(`satellite-${mobilePanel}`)?.focus({ preventScroll: true })
  }, [mobilePanel])

  // A clicked star shows in Selected object until something else is picked or it is closed.
  const closeStar = useCallback(() => setSelectedStar(null), [setSelectedStar])
  useEffect(() => { setSelectedStar(null) }, [selectedId, farTarget, setSelectedStar])
  // Picking anything, on the map, in the catalogue, the quick switch or a list in a panel, opens its Selected object tab.
  const selectionKey = (id: number, target: FarTarget | null, star: number | null) => `${id}|${JSON.stringify(target)}|${star}`
  const pickKey = selectionKey(selectedId, farTarget, selectedStar)
  const lastPick = useRef(pickKey)
  useEffect(() => {
    if (pickKey === lastPick.current) return
    lastPick.current = pickKey
    setRightTab('object')
    // On phones a star has no marker of its own to tap, so its details open in the sheet straight away.
    if (selectedStar !== null) setMobilePanel('details')
  }, [pickKey, selectedStar, setMobilePanel])

  const visitPlace = (place: Place) => {
    if (place.target) {
      selectFar(place.target)
      if (place.close) flyAgain(place.target)
    }
    else {
      if (autoInertial) goHome()
      selectSatellite(SPACE_STATION_ID)
      setFollowPaused(false)
      setFollow(true)
    }
    if (!place.passes) return
    // Passes are in the Observation tab, so bypass the automatic switch to Selected object.
    lastPick.current = selectionKey(SPACE_STATION_ID, null, null)
    setGlobeOnly(false)
    setRightTab('observation')
    setMobilePanel('details')
  }
  const places = usePlaces({ openedFromLink: observing || Boolean(sharedSatellite), selectedId, farTarget,
    passes, stationName: stations.activeStation?.name, simulationTime, onVisit: visitPlace })

  // A location picked on the map fills in the station form, so show it.
  const lastStationPick = useRef(stations.pickCount)
  useEffect(() => {
    if (lastStationPick.current === stations.pickCount) return
    lastStationPick.current = stations.pickCount
    if (observing) return
    setGlobeOnly(false)
    setRightTab('observation')
    setMobilePanel('details')
  }, [stations.pickCount, observing, setMobilePanel])

  // Going to a far view while picking gives up the pick, because there is no Earth to tap there.
  const { setPicking } = stations
  useEffect(() => { if (farTarget) setPicking(false) }, [farTarget, setPicking])

  const { timeLinkParam } = clock
  useUsageCounts({ selectedId, farTarget, tab: rightTab, timeLinkParam, speed: clock.speed, use2D,
    showStarNames: settings.showStarNames, showCatalogueDots: settings.showCatalogueDots })
  useSelectionHistory({ view, onView: destination => { setPicking(false); setView(destination) }, selectedId, farTarget, dataSource,
    observeId: planner.id, onObserveId: planner.setId, sheetSteps: sheet.historySteps, onSheetEntryUsed: sheet.onHistoryEntryUsed,
    exists: (pick) => {
      if (!pick.farTarget) return satellites.length === 0 || satellites.some((satellite) => satellite.id === pick.selectedId)
      if (lagrange.lagrangeList?.status !== 'ready' || deep.deepList?.status !== 'ready') return true
      return !('id' in pick.farTarget) || Boolean(farRowOf(pick.farTarget, switcherFarRows))
    },
    onRestore: (pick) => {
      setFarTarget(pick.farTarget)
      setSelectedId(pick.selectedId)
    } })
  // Whatever is shown joins Recently viewed, however it was reached.
  const shownId = farTarget ? farRowOf(farTarget, switcherFarRows)?.id : selectedId
  useEffect(() => {
    if (shownId !== undefined) setRecentIds((ids) => [shownId, ...ids.filter((id) => id !== shownId)].slice(0, 8))
  }, [shownId])

  const selectedSatellite = satellites.find((satellite) => satellite.id === selectedId)
  const selectedPosition = position?.satellite_id === selectedId ? position : null
  // Name the satellite before the catalogue or its position arrives.
  const selectedName = selectedSatellite ? satelliteDisplayName(selectedSatellite) : featuredSatellites.get(selectedId)?.name ??
    (selectedPosition ? tidyName(selectedPosition.name) : undefined) ?? (lastSelection?.id === selectedId ? lastSelection.name : `NORAD ${selectedId}`)
  const selection: SelectedSatellite = { selectedId, dataSource, selectedName, selectedSatellite, selectedPosition }
  const startupSteps: Record<'catalogue' | 'position' | 'orbit', StartupStep> = {
    catalogue: catalogLoading ? 'loading' : catalogError && satellites.length === 0 ? 'failed' : 'done',
    position: selectedPosition || noPosition ? 'done' : positionError ? 'failed' : 'loading',
    orbit: orbitTrack?.key === orbitKey || noPosition ? 'done' : orbitError ? 'failed' : selectedPosition ? 'loading' : 'waiting',
  }
  // The first-load card covers far views too, with their own steps, so it shows when a page reopens on L1 or deep space.
  const startupDataSteps = startupLoadingSteps({ farTarget, name: selectedName, ...startupSteps, lagrange, deep })
  const startupComplete = startupDataSteps.every((step) => step.status === 'done')
  const [startupFinished, setStartupFinished] = useState(false)
  if (startupComplete && !startupFinished) setStartupFinished(true)
  const startupFailed = server.state === 'unreachable' || startupDataSteps.some((step) => step.status === 'failed')
  const showStartup = !startupFinished && !startupDismissed &&
    (startupSlow || startupFailed || server.state === 'waking')

  // After the first load, picking another satellite or spacecraft shows its own short progress card.
  const farLoadingName = far.deepSpacecraft?.name ?? far.farSpacecraft?.name
  const selectionLoading = farTarget
    ? farLoadingName && { key: JSON.stringify(farTarget), name: farLoadingName, steps: far.deepSpacecraft
      ? farLoadingSteps(far.deepTrajectory?.window === String(deep.deepBlock), Boolean(deep.deepDataError))
      : farLoadingSteps(far.farTrajectory?.window === String(lagrange.lagrangeBlock), Boolean(lagrange.lagrangeDataError)) }
    : (startupFinished || startupDismissed) && { key: `${dataSource}:${selectedId}`, name: selectedName, steps: satelliteLoadingSteps({
      positionReady: Boolean(selectedPosition), positionFailed: Boolean(positionError),
      orbitReady: orbitTrack?.key === orbitKey, orbitFailed: Boolean(orbitError), detailsLoading: discos.discosLoading,
    }) }

  // Everything else the map waits for shows in the same place as those two cards.
  const viewName = farTarget || !autoInertial ? startupViewName(farTarget, selectedName, lagrange, deep) : 'the solar system'
  const farDetail = (farTarget || autoInertial) && !globe.farScenesFailed ? farLoading(farTarget, globe.farScenesLoading, lagrange, deep) : null
  // Planets, moons, landing sites and Lagrange points have no card of their own, so their failures are told here.
  const viewFailed = !globe.farScenesFailed && farFailed(farTarget, lagrange, deep)
  const pickFailed = selectionLoading && !(autoInertial && !farTarget) && selectionLoading.steps[0].status === 'failed'
  const activity = mapActivity({
    globeStarting: !globeReady && !globeError,
    startup: startupFinished || startupDismissed ? null
      : { server: server.state, name: viewName, steps: startupDataSteps },
    failed: pickFailed && !farTarget && noPosition ? { name: selectedName, title: `No position for ${selectedName}`, detail: 'At this date and time' }
      : pickFailed ? { name: selectionLoading.name, detail: farTarget ? 'Its trajectory is unavailable' : 'Trying again…' }
      : viewFailed ? { name: viewName, detail: 'Trying again…' } : null,
    far: farDetail ? { name: viewName, detail: farDetail } : null,
    orbitLoading: !farTarget && !autoInertial && orbitTrack?.key !== orbitKey && !orbitError && !positionError,
    // Earth's basemap isn't drawn in far views.
    imageryLoading: globeReady && !farTarget && !autoInertial && globe.mapLoading,
    name: selectedName,
  })

  useEffect(() => {
    const id = window.setTimeout(() => setStartupSlow(true), 2000)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    if (!selectedPosition) return
    saveLastSelection({
      id: selectedId, source: dataSource,
      name: selectedSatellite ? satelliteDisplayName(selectedSatellite) : featuredSatellites.get(selectedId)?.name ?? tidyName(selectedPosition.name),
      periodMinutes: selectedPosition.orbital_parameters.orbital_period_minutes, category: selectedPosition.category,
    })
  }, [selectedId, dataSource, selectedSatellite, selectedPosition])

  // Escape leaves globe view, unless a window, menu or the location picker takes it first.
  useEffect(() => {
    if (!globeOnly) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !stations.mapPickingRef.current && !document.querySelector('dialog[open]')) setGlobeOnly(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [globeOnly, stations.mapPickingRef])
  useKeepFocus()
  const shown = selectedStar !== null ? { title: REFERENCE_STARS[selectedStar]?.name ?? 'Star', detail: 'Star' } : sheetSummary(selection, farTarget, far)
  const pickReady = selectedStar !== null || (farTarget ? !farDetail && !viewFailed && !pickFailed &&
    (!selectionLoading || selectionLoading.steps[0].status === 'done') : Boolean(selectedPosition))

  const inertialView = isDeepTarget(farTarget) || autoInertial
  const farView = Boolean(farTarget) || autoInertial

  const findSatellite = () => {
    const viewer = globe.viewerRef.current
    if (!viewer || !selectedPosition) return
    // Following again flies to the satellite by itself.
    if (follow && followPaused && !reducedMotion) return setFollowPaused(false)
    if (following && !reducedMotion) return flyToFollowed()
    releaseCloseUp()
    flyToSatellite(viewer, tracking.satellitePositionAt, reducedMotion)
  }

  const retryGlobe = () => {
    stations.setPicking(false)
    globe.retryGlobe()
  }

  const fitOrbit = () => {
    const viewer = globe.viewerRef.current
    if (!viewer || orbitTrack?.key !== orbitKey) return
    pauseFollow()
    fitOrbitView(viewer, orbitTrack)
  }

  const navigate = (destination: View, fromPasses = false) => {
    if (view === destination) return
    if (destination === 'observe') planner.enter(fromPasses, selectedStar !== null)
    setPicking(false)
    setMobilePanel(null)
    setGlobeOnly(false)
    setView(destination)
  }
  const navigation = previewViews ? { view, onNavigate: navigate } : undefined
  const observation = <ObservationTab onObserve={navigation && !farTarget ? () => navigate('observe', true) : undefined}
    filters={passFilters} satelliteId={selectedId} stations={stations} passes={passes} satelliteName={selectedName}
    farName={farTarget ? farPassesNote(farTarget, far) : null} globeReady={globeReady}
    onStartPicking={() => {
      // Locations are on Earth, so fly there first, and keep this tab open meanwhile.
      closeStar()
      lastPick.current = selectionKey(selectedId, null, null)
      if (farView) goHome()
      // On phones the sheet would cover the map.
      setMobilePanel(null)
      globeEl.current?.focus()
    }} simulationTime={simulationTime}/>

  return <main className={`app-shell ${plannerOpen ? 'observing' : ''} sheet-${sheet.size} ${globeOnly ? 'globe-only' : ''} ${clock.enabled ? '' : 'no-timeline'}`}>
    <div className="skip-links">
      <a href={globeReady ? '#orbit-map' : '#globe-status'}>Skip to orbit map</a>
      <a href="#information-tabs" onClick={(event) => {
        if (isPhoneLayout()) {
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
      {clock.enabled && <a href="#simulation-controls" onClick={(event) => {
        if (!globeOnly) return
        event.preventDefault()
        setGlobeOnly(false)
        requestAnimationFrame(() => document.getElementById('simulation-controls')?.focus())
      }}>Skip to simulation controls</a>}
    </div>
    <TopBar navigation={navigation} switcherTrigger={switcherTrigger} clock={clock} observeTime={plannerOpen ? passTime : undefined} simulated={!!planner.instant}
      satellites={satellites} farRows={switcherFarRows} recentIds={plannerOpen ? [...favoriteIds, ...recentIds] : recentIds}
      selectedId={plannerOpen ? observeTarget?.id ?? 0 : selectedId} catalogLoading={catalogLoading}
      onSelect={plannerOpen ? planner.setId : (id) => { selectSatellite(id); setRightTab('object') }}
      onSelectFar={selectFar}
      globeReady={globeReady} globeOnly={globeOnly} onToggleGlobeOnly={() => setGlobeOnly((value) => !value)}
      onSettings={() => { setPicking(false); setView('explore'); setGlobeOnly(false); setRightTab('settings'); setMobilePanel('details') }}/>
    <section ref={sheet.workspaceRef} className={`workspace sheet-${sheet.size} ${sheet.dragging ? 'sheet-dragging' : ''}`}>
      <aside id="satellite-catalogue" aria-label="Satellite catalogue" tabIndex={-1}
        className={`sidebar left-panel ${sheet.panel === 'catalogue' ? 'mobile-panel-open' : ''}`}>
        <SatelliteCatalogue satellites={satellites} loading={catalogLoading} error={catalogError}
          selectedId={selectedId} favoriteIds={favoriteIds}
          lagrange={lagrange.lagrangeList} lagrangeError={lagrange.lagrangeListError} farTarget={farTarget}
          deep={deep.deepList} deepError={deep.deepListError} selectedFarDetail={selectedFarDetail(far)?.detail}
          onSelectFar={selectFar} onSelect={selectSatellite} onFavorite={toggleFavorite} onVisibleIds={setDotIds} onNeedRoom={openFullSheet}/>
      </aside>
      <div className="globe-wrap"><div ref={globeEl} className="globe" id="orbit-map" role="region" tabIndex={globeReady ? 0 : -1} aria-label="Orbit map" aria-describedby="map-keyboard-help"
        onKeyDown={(event) => handleMapKeys(event, globe.viewerRef.current, {
          picking: stations.mapPickingRef.current,
          onCancelPick: () => {
            stations.setPicking(false)
            stations.mapPickButton.current?.focus()
          },
          onPickCenter: (viewer, center) => stations.pickStation(viewer, center, true),
          onZoomIn: closeUp.approach,
          onMove: (zooming) => { if (!(zooming ? closeUp.cameraRef.current?.engaged : turningCloseUp())) pauseFollow() },
        })}/>
        <p className="sr-only" id="map-keyboard-help">Right-click, long press or press Shift+F10 for map options. Use the arrow keys to move the map and plus or minus to zoom. When picking a location, press Enter to select the map center.</p><div className="globe-vignette"/>
        {!globeReady && <div className="globe-status" id="globe-status" tabIndex={-1}>
          <StatusMessage message={globeError} error={Boolean(globeError) && !globe.globeRestarting}/>
          {globeError && !globe.globeRestarting && <button ref={globe.retryGlobeButton} type="button" className="filter" onClick={() => retryGlobe()}>Retry globe</button>}
        </div>}
        {showStartup && <StartupStatus server={server.state} startedAt={server.startedAt} name={startupViewName(farTarget, selectedName, lagrange, deep)}
          dataSteps={startupDataSteps}
          onRetry={server.retry} onDismiss={() => setStartupDismissed(true)}/>}
        {!showStartup && selectionLoading && <SelectionLoading key={selectionLoading.key} name={selectionLoading.name}
          steps={selectionLoading.steps} reducedMotion={reducedMotion} onVisible={setPickCardShown}/>}
        <MapActivity activity={activity} covered={showStartup || pickCardShown}/>
        {globeReady && <MapOverlay globe={globe} markerRef={marker.satelliteMarker} markerKind={selectedIconKind(far, selectedSatellite)}
          markerLabel={far.deepSpacecraft?.name ?? far.surfaceSite?.name ?? far.farSpacecraft?.name ?? selectedName}
          onMarkerClick={() => { closeStar(); setGlobeOnly(false); setRightTab('object'); setMobilePanel('details') }}
          context={{
            settings, dots, selectSatellite, selectedId, dataSource, favoriteIds, toggleFavorite, farRows: switcherFarRows,
            satelliteName: id => {
              const satellite = satellites.find(item => item.id === id)
              return satellite ? satelliteDisplayName(satellite) : `NORAD ${id}`
            },
            openImages: (id, target) => {
              // This selection explicitly opens Images, bypass the automatic switch to Selected object.
              lastPick.current = selectionKey(id, target, null)
              closeStar()
              setGlobeOnly(false)
              setRightTab('images')
              setMobilePanel('details')
            },
          }}
          onCancelPicking={() => {
            stations.setPicking(false)
            if (!observing) setMobilePanel('details')
          }}
          pickingStationLocation={stations.pickingStationLocation} farTarget={farTarget} onFarTarget={flyTo}
          inertialView={inertialView} farView={farView} autoInertial={autoInertial}
          use2D={use2D} onUse2D={(value) => { releaseCloseUp(); setUse2D(value) }} reducedMotion={reducedMotion} follow={following} onPauseFollow={pauseFollow} onFollow={(value) => { releaseCloseUp(); setFollowPaused(false); setFollow(value) }}
          orbitReady={orbitTrack?.key === orbitKey} onFitOrbit={fitOrbit}
          hasPosition={Boolean(selectedPosition)} onFindSatellite={findSatellite} onFindSpacecraft={() => flyAgain()} onZoomIn={closeUp.approach}
          onGoHome={goHome} places={places} placeReached={!farDetail && !viewFailed && !pickFailed} showPlanetOrbits={settings.showPlanetOrbits} showHalos={settings.showHalos} showCatalogueDots={settings.showCatalogueDots && (farView || clock.speed <= MAX_DOT_SPEED)}
          showObserver={stations.groundStations.length > 0} showGroundTrack={showGroundTrack} onShowGroundTrack={setShowGroundTrack}
          visibilityMessage={marker.satelliteVisibilityMessage} onRetryMap={retryGlobe} viewLoadFailed={viewLoadFailed}
          orbitError={orbitError} position={position}/>}
      </div>
      <DetailsPanel rightTab={rightTab} onTabChange={setRightTab} mobileOpen={sheet.panel === 'details'}
        header={selectedStar !== null && rightTab === 'object' ? <StarHeader index={selectedStar}/>
          : <ObjectHeader selection={selection} farTarget={farTarget} far={far} deep={deep} simulationTime={simulationTime}/>}
        object={selectedStar !== null ? <>
          <StarDetails key={selectedStar} index={selectedStar} station={stations.activeStation} time={simulationTime} onClose={closeStar}/>
          <button type="button" className="filter back-to-earth" onClick={closeStar}>Back to {sheetSummary(selection, farTarget, far).title}</button>
        </> : <ObjectTab selection={selection} farTarget={farTarget} onFarTarget={flyTo} far={far} lagrange={lagrange} deep={deep}
          simulationTime={simulationTime} positionError={positionError} discos={discos} serverEpoch={serverEpoch}/>}
        images={<ImagesTab images={images} available={imagesAvailable} missionImagery={farTarget?.kind !== 'planet'}/>}
        observation={observing ? null : observation}
        settings={<SettingsPanel settings={settings} status={globe} timeSimulation={clock.enabled} onTimeSimulation={clock.setEnabled}
          dataSource={dataSource} onDataSource={(source) => {
          preferredSource.current = source
          setDataSource(source)
        }}/>}
        about={<AboutTab selection={selection} farTarget={farTarget} far={far} catalogue={catalogue}/>}/>
      <MobileSheetBar sheet={sheet} summary={shown}/>
    </section>
    {clock.enabled && <Timeline clock={clock} solarSystem={farTarget?.kind === 'preset' || (autoInertial && !farTarget)}/>}
    {plannerOpen && <ObserveView stations={stations} globeReady={globeReady} target={observeTarget} loading={catalogLoading}
      passes={passes} filters={passFilters} at={passTime} simulated={!!planner.instant} onCurrentTime={() => planner.setInstant(null)}
      selectedRise={planner.rise} onSelect={planner.setRise} scroll={planner.scroll}
      onStartPicking={() => {
        planner.pickingFromFar.current = farTarget
        if (farView) goHome()
        requestAnimationFrame(() => globeEl.current?.focus())
      }}
      onISS={() => planner.setId(SPACE_STATION_ID)}
      onSearch={() => switcherTrigger.current?.click()}
      onViewOrbit={id => { navigate('explore'); selectSatellite(id); setRightTab('object') }}/>}
    {navigation && <ViewNavigation {...navigation}/>}
    <PickAnnouncer pick={pickKey} name={shown.title} ready={pickReady}/>
    <PassAlertToasts/>
    <BrokenLinkNotice problems={brokenLink.problems} onDismiss={brokenLink.dismiss}
      showing={farTarget ? far.deepSpacecraft?.name ?? far.farSpacecraft?.name ?? 'the selected view' : selectedName}/>
    <PlacesDialog places={places} ready={globeReady || Boolean(globeError)}/>
  </main>
}
