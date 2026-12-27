import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { BoundingSphere, Cartesian2, Cartesian3, Color, IntersectionTests, Ray, SceneMode, SceneTransforms, type Viewer } from 'cesium'
import { createDirectionArrow, createOrbitPath, type OrbitTrack } from '../orbitPath'
import type { FarTarget } from '../lagrange'
import { FollowCamera, FRAMING } from './followCamera'
import { visibleFitScale, visibleTop } from './globeFraming'
import type { Globe } from './useGlobe'
import type { CloseUp, ModelView } from '../closeup/useCloseUp'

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

/** Flies to the selected satellite and moves the camera along with it, every frame, while Follow is on. Returns a way to fly there again. */
export function useFollowCamera(globe: Globe, options: {
  follow: boolean; selectedId: number; reducedMotion: boolean; farTargetRef: MutableRefObject<FarTarget | null>
  satellitePositionAt: (result: Cartesian3) => Cartesian3 | null
  /** Set while the camera is on its way to the satellite. */
  flyingRef: MutableRefObject<boolean>
  /** Carries the camera instead once the visitor zooms in on a satellite with a 3D model. */
  closeUp: CloseUp
}) {
  const { viewerRef, farCameraRef, globeAttempt, globeReady } = globe
  const latest = useRef(options)
  latest.current = options
  const { follow, selectedId, flyingRef, closeUp } = options
  const { cameraRef: closeCameraRef, release } = closeUp
  const cameraRef = useRef<FollowCamera | null>(null)
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !follow) return
    const camera = new FollowCamera(viewer.scene)
    cameraRef.current = camera
    const satellite = new Cartesian3()
    const stop = viewer.scene.preRender.addEventListener(() => {
      const { satellitePositionAt, reducedMotion, farTargetRef } = latest.current
      const farCamera = farCameraRef.current
      if (farTargetRef.current || farCamera?.flying) camera.reframe()
      // Zooming far out and back in by hand keeps the visitor's own view.
      else if (farCamera?.engaged || closeCameraRef.current?.engaged) camera.suspend()
      else if (satellitePositionAt(satellite)) camera.step(satellite, reducedMotion)
      flyingRef.current = camera.flying
    })
    return () => {
      stop()
      cameraRef.current = null
      flyingRef.current = false
    }
    // Turning Follow back on, picking another satellite or restarting the globe frames the satellite afresh.
  }, [follow, selectedId, globeAttempt, globeReady, viewerRef, farCameraRef, flyingRef, closeCameraRef])
  return useCallback(() => {
    release()
    cameraRef.current?.reframe()
  }, [release])
}

/**
 * Keeps the HTML spacecraft marker on top of the selected satellite or far spacecraft each frame,
 * and reports when it is off-screen or behind Earth.
 */
export function useSpacecraftMarker(globe: Globe, satellitePositionAt: (result: Cartesian3) => Cartesian3 | null,
  currentAnimationTimestamp: () => number, farTargetRef: MutableRefObject<FarTarget | null>, modelViewRef: MutableRefObject<ModelView>) {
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
        if (outsideMap) message = 'is off-screen.'
        if (scene.mode === SceneMode.SCENE3D) {
          Cartesian3.clone(camera.positionWC, sightline.origin)
          Cartesian3.subtract(satellite, sightline.origin, sightline.direction)
          const distance = Cartesian3.magnitude(sightline.direction)
          if (distance > 0) {
            Cartesian3.divideByScalar(sightline.direction, distance, sightline.direction)
            if (Cartesian3.dot(sightline.direction, camera.directionWC) <= 0) message = 'is off-screen.'
            const earth = IntersectionTests.rayEllipsoid(sightline, scene.globe.ellipsoid)
            if (earth && earth.start < distance && earth.stop > 0 && !farMarker) message = 'is behind Earth.'
            const planet = target?.kind === 'deep' ? deepSceneRef.current?.hiddenBehindPlanet(sightline.origin, currentAnimationTimestamp()) : null
            if (planet && !message) message = `is behind ${planet}.`
          }
        }
      }
      const marker = satelliteMarker.current
      if (marker) {
        marker.hidden = !projected || Boolean(message)
        if (projected && !message) {
          marker.style.transform = `translate(${projected.x}px, ${projected.y}px)`
          // The 3D model stands in for the icon, and the name moves up to clear it, as far as the map has room.
          const { shown, pixels } = modelViewRef.current
          marker.toggleAttribute('data-model', shown)
          const room = Math.min(projected.y - visibleTop(scene), scene.canvas.clientHeight / 2) - 60
          marker.style.setProperty('--model-radius', `${shown ? Math.round(Math.max(16, Math.min(pixels, room))) : 0}px`)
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
  let destination = Cartesian3.multiplyByScalar(point, FRAMING, new Cartesian3())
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
