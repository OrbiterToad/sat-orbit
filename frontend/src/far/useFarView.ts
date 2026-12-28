import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { Cartesian2, Cartesian3, Matrix3, SceneMode, type Viewer } from 'cesium'
import { isDeepTarget, isLagrangeTarget, rotatingToFixed, type FarTarget, type RotatingSeries } from '../lagrange'
import { presetRanges, type HelioSeries } from '../deepSpace'
import { bodyFixedToEcliptic, dwarfSystem, planetName, planetViewRange, PLANET_BODIES } from './planetBodies'
import { siteById } from './surfaceSites'
import { deepLive, lagrangeLive } from './farLive'
import { pickAround } from '../map/sharpness'
import { FRAMING } from '../map/followCamera'
import type { Globe } from '../map/useGlobe'
import type { LagrangeData } from './useLagrangeData'
import type { DeepSpaceData } from './useDeepSpaceData'
import { modelRadius, type CraftPose } from '../closeup/craftPose'
import { farModelFor } from '../closeup/farModels'
import type { ModelView } from '../closeup/useCloseUp'

type FarViewOptions = {
  globe: Globe
  farTarget: FarTarget | null
  farTargetRef: MutableRefObject<FarTarget | null>
  /** Increments to fly to the same far target again. */
  farFlight: number
  /** The farthest the selected Earth satellite gets from Earth's centre, in km. */
  orbitReachKm: number
  setFarTarget: (target: FarTarget | null) => void
  setUse2D: (value: boolean) => void
  reducedMotion: boolean
  currentAnimationTimestamp: () => number
  lagrange: LagrangeData
  deep: DeepSpaceData
  showHalos: boolean
  showPlanetOrbits: boolean
  /** When off, a dwarf planet (with its moon and orbit) is drawn only while it is the target. */
  showDwarfPlanets: boolean
  /** The catalogue's other far spacecraft, drawn as faint dots (empty when the setting is off). */
  lagrangeOthers?: Map<number, RotatingSeries>
  deepOthers?: Map<number, HelioSeries>
  /** Where the selected satellite is now (world m), so the flight back to Earth ends above it. */
  satellitePositionAt: (result: Cartesian3) => Cartesian3 | null
  /** The Moon display setting: Cesium's own Moon is hidden in the Sun-centred view, which draws its own. */
  showMoon: boolean
  /** The selected craft's 3D model on the map. */
  modelViewRef: MutableRefObject<ModelView>
  /** Flights to a craft with a 3D model end close enough to see it. */
  arriveClose: boolean
}

/** Where such a flight ends, in model radii from the craft. */
const ARRIVE_RADII = 7
/**
 * Zooming in on an L1/L2 craft, the view moves over from where the craft was on arrival to where it is now. Fully there
 * at the first range (m), well before its model shows.
 */
const CRAFT_RANGE = [1e8, 1e9]

/**
 * Zooming out from Earth, the Sun-centred view takes over at this distance, just before Earth would vanish behind the
 * selected satellite's marker. A satellite on a very long orbit pushes it out, so its whole orbit still fits the view.
 */
const INERTIAL_FROM_M = 3e8
const ORBIT_VIEW_FACTOR = 5
/** Zooming back in, it lets go a little closer than it took over, so the two don't flicker at the edge. */
const INERTIAL_UNTIL = 0.67

/**
 * Drives the Sun–Earth rotating and Sun-centred views: feeds data to both far scenes, runs one loop
 * for the scenes and the far camera, switches to the Sun-centred frame when zooming far out, and flies
 * between Earth and far targets.
 */
export function useFarView(options: FarViewOptions) {
  const {
    globe, farTarget, farTargetRef, farFlight, orbitReachKm, setFarTarget, setUse2D, reducedMotion, currentAnimationTimestamp,
    lagrange, deep, showHalos, showPlanetOrbits, showDwarfPlanets, showMoon, lagrangeOthers, deepOthers, modelViewRef, arriveClose, satellitePositionAt,
  } = options
  const heldFocus = useRef<number[] | null>(null)
  const satellitePositionRef = useRef(satellitePositionAt)
  satellitePositionRef.current = satellitePositionAt
  const aboveSatellite = () => {
    const position = satellitePositionRef.current(new Cartesian3())
    return position && { position, distance: FRAMING * Cartesian3.magnitude(position) }
  }
  const inertialFromRef = useRef(INERTIAL_FROM_M)
  inertialFromRef.current = Math.max(INERTIAL_FROM_M, orbitReachKm * 1000 * ORBIT_VIEW_FACTOR)
  const showMoonRef = useRef(showMoon)
  showMoonRef.current = showMoon
  const { viewerRef, lagrangeSceneRef, deepSceneRef, farCameraRef, globeAttempt, globeReady, farScenesReady, farScenesFailed, loadFarScenes } = globe
  const { lagrangeList, lagrangeTrajectories, lagrangePoints, halos } = lagrange
  const { setDeepWanted, deepList, deepTrajectories, deepPlanets, planetOrbits, deepSelectedId, deepLocal, deepLocalPending, deepLocalMissing, orbiterPlanet, setMoonsWanted, moonsLocal } = deep
  const orbitMissingRef = useRef(deepLocalMissing)
  orbitMissingRef.current = deepLocalMissing
  const orbiterPlanetRef = useRef(orbiterPlanet)
  orbiterPlanetRef.current = orbiterPlanet
  const frameKindRef = useRef<'rotating' | 'inertial'>('rotating')
  const autoInertialRef = useRef(false)
  const [autoInertial, setAutoInertial] = useState(false)
  const startedFlight = useRef('')
  const previousFarTarget = useRef<FarTarget | null>(null)

  // The far scenes load on first use: when a far target is picked (or comes from a shared link)…
  useEffect(() => { if (farTarget) loadFarScenes() }, [farTarget, loadFarScenes])

  // …or when zooming far enough out that the Sun-centred view will take over.
  useEffect(() => {
    const viewer = viewerRef.current
    // After a failure, wait for the next pick or a reload: asking on every frame would never stop.
    if (!viewer || farScenesReady || farScenesFailed) return
    return viewer.scene.preRender.addEventListener(() => {
      if (Cartesian3.magnitude(viewer.camera.positionWC) > INERTIAL_FROM_M / 2) loadFarScenes()
    })
  }, [globeAttempt, globeReady, farScenesReady, farScenesFailed, viewerRef, loadFarScenes])

  useEffect(() => {
    lagrangeSceneRef.current?.setData({
      list: lagrangeList?.spacecraft ?? [],
      trajectories: new Map([...lagrangeTrajectories].map(([id, value]) => [id, value.series])),
      points: lagrangePoints,
      halos,
      selectedId: farTarget?.kind === 'spacecraft' ? farTarget.id : null,
      showHalos,
      others: lagrangeOthers,
    })
  }, [lagrangeList, lagrangeTrajectories, lagrangePoints, halos, farTarget, showHalos, lagrangeOthers, globeAttempt, globeReady, farScenesReady, lagrangeSceneRef])

  // With dwarf planets off, only the one being visited is drawn (also for a craft or its flyby there).
  const visitedDwarf = dwarfSystem(farTarget?.kind === 'planet' ? farTarget.planet : deepLocal?.planet)
  useEffect(() => {
    const drawn = <T,>(bodies: Record<string, T>) => showDwarfPlanets ? bodies
      : Object.fromEntries(Object.entries(bodies).filter(([key]) => [null, visitedDwarf].includes(dwarfSystem(key))))
    deepSceneRef.current?.setData({
      list: deepList?.spacecraft ?? [],
      trajectories: new Map([...deepTrajectories].map(([id, value]) => [id, value.series])),
      planets: drawn(deepPlanets),
      orbits: drawn(planetOrbits),
      selectedId: deepSelectedId,
      local: deepLocal,
      orbiterPlanet,
      showPlanetOrbits,
      others: deepOthers,
      moons: moonsLocal,
    })
  }, [deepList, deepTrajectories, deepPlanets, planetOrbits, deepSelectedId, deepLocal, orbiterPlanet, showPlanetOrbits, showDwarfPlanets, visitedDwarf, deepOthers, moonsLocal, globeAttempt, globeReady, farScenesReady, deepSceneRef])

  // One loop drives both far scenes and the far camera, and switches to the Sun-centred frame when zooming far out.
  useEffect(() => {
    const viewer = viewerRef.current
    const lagrangeScene = lagrangeSceneRef.current
    const deepScene = deepSceneRef.current
    const farCamera = farCameraRef.current
    if (!viewer || !lagrangeScene || !deepScene || !farCamera) return
    const rotation = new Matrix3()
    return viewer.scene.preRender.addEventListener(() => {
      const picked = farTargetRef.current
      // While a new pick is still loading, stay with the view before it, so a flight under way finishes instead of freezing.
      const target = picked && picked !== previousFarTarget.current && farCamera.engaged ? previousFarTarget.current : picked
      const time = currentAnimationTimestamp()
      const distance = Cartesian3.magnitude(viewer.camera.positionWC)
      if (!picked && !farCamera.engaged && viewer.scene.mode === SceneMode.SCENE3D && distance > inertialFromRef.current) {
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
      if (autoInertialRef.current && (picked || !farCamera.engaged || (distance < inertialFromRef.current * INERTIAL_UNTIL && !farCamera.flying))) {
        if (!picked && farCamera.engaged) farCamera.release()
        autoInertialRef.current = false
        setAutoInertial(false)
      }
      const engagedOnly = !target && farCamera.engaged
      const lagrangeMode = isLagrangeTarget(target) || (engagedOnly && frameKindRef.current === 'rotating')
      const deepMode = isDeepTarget(target) || autoInertialRef.current || (engagedOnly && frameKindRef.current === 'inertial')
      const updateCamera = viewer.scene.mode === SceneMode.SCENE3D && (!target || previousFarTarget.current === target)
      lagrangeScene.show = lagrangeMode
      deepScene.show = deepMode
      if (viewer.scene.moon) viewer.scene.moon.show = showMoonRef.current && !deepMode
      if (lagrangeMode) {
        lagrangeScene.update(time)
        rotatingToFixed(time, rotation)
        // Follow an L1/L2 spacecraft only while flying to it. Afterwards the view holds still in the rotating frame,
        // where the orbit barely moves, so simulated time shows the spacecraft travelling along its orbit.
        // "Find selected" flies to it again. Zooming in on a craft with a 3D model goes to the craft itself.
        const focus = () => {
          if (!isLagrangeTarget(target)) return [0, 0, 0]
          const position = lagrangeScene.positionOf(target, time)
          if (farCamera.flying || !heldFocus.current) return heldFocus.current = position
          if (target.kind !== 'spacecraft') return position
          if (!position || !farModelFor(target.id)) return null
          const [close, wide] = CRAFT_RANGE.map(Math.log)
          const share = Math.min(1, Math.max(0, (wide - Math.log(Cartesian3.magnitude(viewer.camera.position))) / (wide - close)))
          if (share === 1) heldFocus.current = position
          return heldFocus.current.map((km, axis) => km + (position[axis] - km) * share)
        }
        if (updateCamera) farCamera.update({ rotation, origin: Cartesian3.ZERO }, focus)
      } else if (deepMode) {
        // Move the camera first: the scene sizes each globe from the camera's distance, and the Earth-fixed world
        // turns ~1,600 km per frame out at Saturn, which would make a small moon look ten times too far away.
        const frame = deepScene.frameAt(time)
        deepScene.closeUp = modelViewRef.current.shown && !orbitMissingRef.current
        if (frame && updateCamera) farCamera.update(frame, () => target?.kind === 'deep' ? deepScene.positionOf(target.id, time)
          : target?.kind === 'site' ? deepScene.sitePosition(target.site, time)
          : target?.kind === 'planet' ? deepScene.planetAt(target.planet, time)
          : target?.kind === 'preset' ? [0, 0, 0] : deepScene.earthAt(time))
        // Put at its planet for want of its orbit, the craft would leave a camera close by inside the planet.
        if (orbitMissingRef.current && target?.kind === 'deep' && orbiterPlanetRef.current && !farCamera.flying) farCamera.limitRange(planetViewRange(orbiterPlanetRef.current))
        deepScene.update(time, distance)
        if (deepScene.nearMoonSystem) setMoonsWanted(deepScene.nearMoonSystem)
      }
    })
    // Scene refs are rebuilt with the globe, which globeAttempt and globeReady track.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentAnimationTimestamp, globeAttempt, globeReady, farScenesReady])

  useEffect(() => {
    const viewer = viewerRef.current
    const lagrangeScene = lagrangeSceneRef.current
    const deepScene = deepSceneRef.current
    const farCamera = farCameraRef.current
    // Wait for the globe: a far target from a shared link is set before the viewer finishes starting up.
    if (!viewer || !lagrangeScene || !deepScene || !farCamera || !globeReady) return
    const duration = reducedMotion ? 0 : 3600
    const closeRange = (pose: CraftPose | null, id: number) => arriveClose && pose && farModelFor(id) ? ARRIVE_RADII * modelRadius(pose.clearance) : null
    const key = farTarget ? `${globeAttempt}:${JSON.stringify(farTarget)}:${farFlight}` : ''
    if (farTarget) setUse2D(false)

    const fly = () => {
      if (viewer.scene.mode !== SceneMode.SCENE3D) return
      if (farTarget && key === startedFlight.current) {
        previousFarTarget.current = farTarget
        return
      }
      const now = currentAnimationTimestamp()
      if (isLagrangeTarget(farTarget)) {
        const position = lagrangeScene.positionOf(farTarget, now)
        if (!position) return
        const rotation = rotatingToFixed(now, new Matrix3())
        const range = farTarget.kind === 'spacecraft' ? closeRange(lagrangeScene.poseOf(farTarget, now), farTarget.id) ?? 3e9 : farTarget.point === 'both' ? 5.2e9 : 3e9
        frameKindRef.current = 'rotating'
        farCamera.flyTo(position, range, { rotation, origin: Cartesian3.ZERO }, duration)
      } else if (isDeepTarget(farTarget)) {
        // Wait for a planet orbiter's fine samples, so the flight ends on the spacecraft and frames its orbit.
        if (farTarget.kind === 'deep' && deepLocalPending) return
        const frame = deepScene.frameAt(now)
        const position = farTarget.kind === 'deep' ? deepScene.positionOf(farTarget.id, now)
          : farTarget.kind === 'planet' ? deepScene.planetAt(farTarget.planet, now)
          : farTarget.kind === 'site' ? deepScene.sitePosition(farTarget.site, now) : [0, 0, 0]
        if (!frame || !position) return
        const close = farTarget.kind === 'deep' ? closeRange(deepScene.poseOf(farTarget.id, now), farTarget.id) : null
        const range = close ?? (farTarget.kind === 'preset' ? presetRanges[farTarget.preset]
          : farTarget.kind === 'planet' ? planetViewRange(farTarget.planet)
          : farTarget.kind === 'site' ? planetViewRange(siteById(farTarget.site)?.body ?? '') * 0.9
          : farTarget.kind === 'deep' && deepScene.localViewRange(farTarget.id, now) ? deepScene.localViewRange(farTarget.id, now)!
          // An orbiter whose orbit isn't loaded is shown as its planet (see positionOf).
          : farTarget.kind === 'deep' && orbiterPlanet ? planetViewRange(orbiterPlanet) * 1.2
          : Math.min(2e14, Math.max(2e10, 0.6 * Math.hypot(...position) * 1000)))
        frameKindRef.current = 'inertial'
        // Rovers and landers are seen from straight above their site, so the planet never hides them.
        let view = farTarget.kind === 'deep' ? deepScene.surfaceView(farTarget.id, now) ?? undefined
          : farTarget.kind === 'site' ? deepScene.siteView(farTarget.site, now) ?? undefined : undefined
        // A craft far out in the solar system: turn the view so the Sun and inner planets sit straight above it
        // on screen, clear of the map controls down the right-hand edge.
        if (!view && farTarget.kind === 'deep' && !orbiterPlanet && !deepScene.localViewRange(farTarget.id, now)) view = sunAheadView(position)
        farCamera.flyTo(position, range, { rotation: frame.rotation.clone(), origin: frame.origin.clone() }, duration, false, view)
      } else if (previousFarTarget.current && farCamera.engaged) {
        if (frameKindRef.current === 'rotating') {
          farCamera.flyHome({ rotation: rotatingToFixed(now, new Matrix3()), origin: Cartesian3.ZERO }, duration, aboveSatellite())
        } else {
          const frame = deepScene.frameAt(now)
          if (frame) farCamera.flyHome({ rotation: frame.rotation.clone(), origin: frame.origin.clone() }, duration, aboveSatellite())
          else farCamera.release()
        }
      }
      startedFlight.current = key
      previousFarTarget.current = farTarget
      viewer.scene.requestRender()
    }

    // Wait for 3D before taking over the camera from the 2D morph.
    if (farTarget && viewer.scene.mode !== SceneMode.SCENE3D) return viewer.scene.morphComplete.addEventListener(fly)
    fly()
    // Scene refs are rebuilt with the globe, which globeReady tracks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farTarget, farFlight, reducedMotion, currentAnimationTimestamp, globeAttempt, globeReady, farScenesReady, lagrangePoints, lagrangeTrajectories, deepPlanets, deepTrajectories, deepLocalPending])

  /** Leaves the far view and flies back to Earth. */
  const goHome = () => {
    if (farTarget) return setFarTarget(null)
    const deepScene = deepSceneRef.current
    const frame = deepScene?.frameAt(currentAnimationTimestamp())
    autoInertialRef.current = false
    setAutoInertial(false)
    if (frame) farCameraRef.current?.flyHome({ rotation: frame.rotation.clone(), origin: frame.origin.clone() }, reducedMotion ? 0 : 3600, aboveSatellite())
    else farCameraRef.current?.release()
  }

  return { autoInertial, goHome }
}

/** The spacecraft or body under a click in a far view, if any. Earth has no far target of its own: going there leaves the far view. */
export function pickFarTarget(viewer: Viewer, position: Cartesian2, includeSurface = false): FarTarget | 'earth' | null {
  // A little slack, so small dots are easy to tap.
  const picked: unknown = pickAround(viewer.scene, position, 14)
  const pickedId = (picked as { id?: { lagrangeId?: number; deepId?: number; planet?: string; surfacePlanet?: string } } | undefined)?.id
  if (includeSurface && pickedId?.surfacePlanet) return { kind: 'planet', planet: pickedId.surfacePlanet }
  if (typeof pickedId?.deepId === 'number') return { kind: 'deep', id: pickedId.deepId }
  if (pickedId?.planet === 'earth') return 'earth'
  if (typeof pickedId?.planet === 'string' && pickedId.planet in PLANET_BODIES) return { kind: 'planet', planet: pickedId.planet }
  if (typeof pickedId?.lagrangeId === 'number') return { kind: 'spacecraft', id: pickedId.lagrangeId }
  return null
}

/** The selected far spacecraft, its live values at the simulation time, and titles for the far views. */
export function describeFarSelection(farTarget: FarTarget | null, lagrange: LagrangeData, deep: DeepSpaceData, simulationTime: Date) {
  const deepSpacecraft = farTarget?.kind === 'deep' ? deep.deepList?.spacecraft.find((item) => item.id === farTarget.id) ?? null : null
  const deepTrajectory = deepSpacecraft ? deep.deepTrajectories.get(deepSpacecraft.id) : undefined
  const deepLiveValues = deepSpacecraft ? deepLive(deepTrajectory?.series, deep.deepPlanets.earth?.series, simulationTime.getTime(),
    { planet: deep.orbiterPlanet, planets: deep.deepPlanets, local: deep.deepLocal, toEcliptic: bodyFixedToEcliptic }) : null
  const deepMessage = deep.deepDataError || (deep.deepLocalMissing && deep.orbiterPlanet && deepLiveValues
    ? `JPL Horizons has no orbit for this spacecraft at this time, so it is shown at ${deep.orbiterPlanet === 'moon' ? 'the Moon' : planetName(deep.orbiterPlanet)} without one.` : '') || (deepSpacecraft && deepTrajectory && !deepLiveValues ? 'This time is outside the loaded Horizons window.' : '')
  const farSpacecraft = farTarget?.kind === 'spacecraft' ? lagrange.lagrangeList?.spacecraft.find((item) => item.id === farTarget.id) ?? null : null
  const farTrajectory = farSpacecraft ? lagrange.lagrangeTrajectories.get(farSpacecraft.id) : undefined
  const farLive = farSpacecraft ? lagrangeLive(farTrajectory?.series, farTrajectory?.speeds, lagrange.lagrangePoints, simulationTime.getTime()) : null
  const farTrajectoryMessage = lagrange.lagrangeDataError || (farSpacecraft && farTrajectory && !farLive ? 'This time is outside the loaded Horizons window.' : '')
  const surfaceSite = farTarget?.kind === 'site' ? siteById(farTarget.site) : null
  // A landing site sits on its body, so its distance and signal delay are the body's (its radius is negligible).
  const siteLive = surfaceSite ? deepLive(deep.deepPlanets[surfaceSite.body]?.series, deep.deepPlanets.earth?.series, simulationTime.getTime()) : null
  const deepViewTitle = surfaceSite ? surfaceSite.name : farTarget?.kind === 'planet' ? planetName(farTarget.planet) : farTarget?.kind === 'preset'
    ? farTarget.preset === 'inner' ? 'Inner planets' : farTarget.preset === 'outer' ? 'Outer planets' : 'Heliosphere' : 'Deep space'
  const lagrangeViewTitle = farTarget?.kind === 'point' && farTarget.point !== 'both' ? `Sun–Earth ${farTarget.point}` : 'Sun–Earth L1 and L2'
  return {
    deepSpacecraft, deepTrajectory, deepLiveValues, deepMessage,
    farSpacecraft, farTrajectory, farLive, farTrajectoryMessage,
    deepViewTitle, lagrangeViewTitle, surfaceSite, siteLive,
  }
}

export type FarSelection = ReturnType<typeof describeFarSelection>

/**
 * Camera offset (heliocentric ecliptic) for a craft far from the Sun: behind it and above the line to the Sun,
 * 27° off that line, so the Sun and inner planets sit straight above the craft on screen wherever it is.
 */
function sunAheadView(position: number[]) {
  const distance = Math.hypot(...position) || 1
  const sun = position.map((value) => -value / distance)
  // Ecliptic north, made square to the line to the Sun, is "up" on screen.
  const lift = [-sun[2] * sun[0], -sun[2] * sun[1], 1 - sun[2] * sun[2]]
  const liftLength = Math.hypot(...lift) || 1
  const angle = 27 * Math.PI / 180
  return sun.map((value, axis) => -Math.cos(angle) * value + Math.sin(angle) * lift[axis] / liftLength)
}
