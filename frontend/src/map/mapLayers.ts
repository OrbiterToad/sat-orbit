import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { BoundingSphere, Cartesian2, Cartesian3, Color, IntersectionTests, Matrix4, Ray, SceneMode, SceneTransforms, type Viewer } from 'cesium'
import { createDirectionArrow, createOrbitPath, type OrbitTrack } from '../orbitPath'
import type { FarTarget } from '../lagrange'
import type { Position } from '../api'
import { visibleFitScale, visibleTop } from './globeFraming'
import type { Globe } from './useGlobe'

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
    path.ground.show = showGroundTrackRef.current && !orbitTrack.ring
    scene.primitives.add(path.orbit)
    scene.primitives.add(path.ground)
    scene.primitives.add(direction.collection)
    const updatePath = scene.preRender.addEventListener(() => {
      const time = currentAnimationTimestamp()
      // Earth-only layers stay hidden while the camera is out in the Sun–Earth frame.
      const far = Boolean(farTargetRef.current) || Boolean(farCameraRef.current?.engaged)
      path.setTime(time)
      path.orbit.show = !far
      // A fast-playback ring (see OrbitTrack) has no meaningful ground track or arrow.
      path.ground.show = showGroundTrackRef.current && !far && !orbitTrack.ring
      direction.collection.show = !far && !orbitTrack.ring
      if (!far && !orbitTrack.ring) direction.update(time)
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
  const framed = useRef<number | null>(null)
  // Turning Follow back on, or a far view in between, frames the satellite afresh.
  useEffect(() => { if (!follow || farTarget) framed.current = null }, [follow, farTarget])
  // A restarted globe starts again from the home view, so it frames the satellite afresh too.
  useEffect(() => { framed.current = null }, [globeAttempt])
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !follow || !position || position.satellite_id !== selectedId) return
    if (farTarget || farCameraRef.current?.engaged) return
    const { camera } = viewer
    const satellite = Cartesian3.fromArray(position.ecef_km.map((km) => km * 1000))
    // The first flight to a satellite frames it at 2.4× its distance from Earth's centre. After that,
    // keep the distance the visitor zoomed to, so zooming works while following.
    const first = framed.current !== selectedId
    // With reduced motion there are no camera flights, but a new selection (for example from a link)
    // is still framed once, without animation, instead of being left wherever the home view puts it.
    if (reducedMotion && !first) return
    const distance = first ? Cartesian3.magnitude(satellite) * 2.4
      : Math.max(Cartesian3.magnitude(camera.positionWC), Cartesian3.magnitude(satellite) * 1.05)
    const destination = Cartesian3.multiplyByScalar(Cartesian3.normalize(satellite, satellite), distance, satellite)
    if (reducedMotion) {
      camera.setView({ destination })
      framed.current = selectedId
      return
    }
    // Only a flight that finishes counts as framed; an interrupted one frames from scratch next time.
    camera.flyTo({ destination, duration: speed === 1 ? 1.3 : 0.8, complete: () => { framed.current = selectedId } })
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
        // The clock has moved on since this frame was placed, which shows this close to the craft.
        : farCameraRef.current?.riding ? Matrix4.getTranslation(camera.transform, point)
        : target?.kind === 'spacecraft' ? lagrangeSceneRef.current?.selectedWorldPosition(currentAnimationTimestamp(), point) ?? null
          : target?.kind === 'deep' ? deepSceneRef.current?.selectedWorldPosition(currentAnimationTimestamp(), point) ?? null
            : target?.kind === 'site' ? deepSceneRef.current?.siteWorldPosition(target.site, currentAnimationTimestamp(), point) ?? null : null
      if (satellite && scene.mode !== SceneMode.MORPHING) {
        const farMarker = far
        projected = SceneTransforms.worldToWindowCoordinates(scene, satellite, windowPoint)
        const { clientWidth, clientHeight } = scene.canvas
        // On phones the canvas runs on beyond the part of the map that the sheet leaves free.
        const top = visibleTop(scene)
        const outsideMap = !projected || projected.x < 0 || projected.y < top ||
          projected.x > clientWidth || projected.y > clientHeight - top
        if (outsideMap) message = 'Selected satellite is off-screen.'
        if (scene.mode === SceneMode.SCENE3D) {
          Cartesian3.clone(camera.positionWC, sightline.origin)
          Cartesian3.subtract(satellite, sightline.origin, sightline.direction)
          const distance = Cartesian3.magnitude(sightline.direction)
          if (distance > 0) {
            Cartesian3.divideByScalar(sightline.direction, distance, sightline.direction)
            if (Cartesian3.dot(sightline.direction, camera.directionWC) <= 0) message = 'Selected satellite is off-screen.'
            const earth = IntersectionTests.rayEllipsoid(sightline, scene.globe.ellipsoid)
            if (earth && earth.start < distance && earth.stop > 0 && !farMarker) message = 'Selected satellite is behind Earth.'
            const planet = target?.kind === 'deep' ? deepSceneRef.current?.hiddenBehindPlanet(sightline.origin, currentAnimationTimestamp()) : null
            if (planet && !message) message = `Selected spacecraft is behind ${planet}.`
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
  bounds.radius *= 1.2 * visibleFitScale(viewer.scene)
  viewer.camera.flyToBoundingSphere(bounds, { duration: 0 })
}
