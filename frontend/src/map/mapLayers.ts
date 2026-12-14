import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { BoundingSphere, Cartesian2, Cartesian3, Color, IntersectionTests, Ray, SceneMode, SceneTransforms, type Viewer } from 'cesium'
import { createDirectionArrow, createOrbitPath, type OrbitTrack } from '../orbitPath'
import type { FarTarget } from '../lagrange'
import type { GroundStation, Position } from '../api'
import type { Globe } from './useGlobe'

/** Marks the active observer location on the globe. Hidden in the far-space views. */
export function useStationMarker(globe: Globe, groundStations: GroundStation[], groundStationId: number | '', farTarget: FarTarget | null) {
  const { viewerRef, globeAttempt } = globe
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    const station = groundStations.find((item) => item.id === groundStationId)
    if (!station || farTarget) return
    const marker = viewer.entities.add({ name: station.name, position: Cartesian3.fromDegrees(station.longitude, station.latitude, station.altitude_m), point: { pixelSize: 8, color: Color.fromCssColorString('#6fe0d0'), outlineColor: Color.fromCssColorString('#071018'), outlineWidth: 2 }, label: { text: station.name, font: '500 14px DM Sans, sans-serif', fillColor: Color.fromCssColorString('#b8eee7'), outlineColor: Color.fromCssColorString('#071018'), outlineWidth: 3, style: 2, pixelOffset: new Cartesian3(0, -18, 0) } })
    return () => { if (!viewer.isDestroyed()) viewer.entities.remove(marker) }
  }, [groundStationId, groundStations, globeAttempt, farTarget, viewerRef])
}

/** Draws the selected satellite's orbit, ground track and direction-of-travel arrow, updated every frame. */
export function useOrbitPath(globe: Globe, orbitTrack: OrbitTrack | null, orbitKey: string, showGroundTrack: boolean,
  currentAnimationTimestamp: () => number, farTargetRef: MutableRefObject<FarTarget | null>) {
  const { viewerRef, farCameraRef, globeAttempt } = globe
  const showGroundTrackRef = useRef(showGroundTrack)
  showGroundTrackRef.current = showGroundTrack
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
  }, [orbitTrack, orbitKey, currentAnimationTimestamp, globeAttempt, viewerRef, farCameraRef, farTargetRef])
}

/** Flies the camera along with the selected satellite while Follow is on. */
export function useFollowCamera(globe: Globe, options: {
  follow: boolean; position: Position | null; selectedId: number; speed: number; reducedMotion: boolean; farTarget: FarTarget | null
}) {
  const { viewerRef, farCameraRef, globeAttempt } = globe
  const { follow, position, selectedId, speed, reducedMotion, farTarget } = options
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || reducedMotion || !follow || !position || position.satellite_id !== selectedId) return
    if (farTarget || farCameraRef.current?.engaged) return
    const { camera } = viewer
    const destination = Cartesian3.fromArray(position.ecef_km.map((km) => km * 2400))
    camera.flyTo({ destination, duration: speed === 1 ? 1.3 : 0.8 })
    return () => { if (!viewer.isDestroyed()) camera.cancelFlight() }
  }, [follow, position, selectedId, speed, reducedMotion, globeAttempt, farTarget, viewerRef, farCameraRef])
}

/**
 * Keeps the HTML spacecraft marker on top of the selected satellite or far spacecraft each frame,
 * and reports when it is off-screen or behind Earth.
 */
export function useSpacecraftMarker(globe: Globe, satellitePositionAt: (result: Cartesian3) => Cartesian3 | null,
  currentAnimationTimestamp: () => number, farTargetRef: MutableRefObject<FarTarget | null>) {
  const { viewerRef, farCameraRef, lagrangeSceneRef, deepSceneRef, globeAttempt, globeError } = globe
  const satelliteMarker = useRef<HTMLDivElement>(null)
  const [satelliteVisibilityMessage, setSatelliteVisibilityMessage] = useState('')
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
    // Scene refs are read each frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [satellitePositionAt, globeAttempt, globeError])
  return { satelliteMarker, satelliteVisibilityMessage }
}

/** Flies to the selected satellite's current position. */
export function flyToSatellite(viewer: Viewer, satellitePositionAt: (result: Cartesian3) => Cartesian3 | null, reducedMotion: boolean) {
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

/** Frames Earth and the whole loaded orbit. */
export function fitOrbitView(viewer: Viewer, orbitTrack: OrbitTrack) {
  const positions = orbitTrack.samples.map(({ ecef_km: [x, y, z] }) =>
    new Cartesian3(x * 1000, y * 1000, z * 1000),
  )
  const path = BoundingSphere.fromPoints(positions)
  const earth = new BoundingSphere(Cartesian3.ZERO, viewer.scene.globe.ellipsoid.maximumRadius)
  const bounds = BoundingSphere.union(earth, path)
  bounds.radius *= 1.2
  viewer.camera.flyToBoundingSphere(bounds, { duration: 0 })
}
