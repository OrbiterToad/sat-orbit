import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { Cartesian2, Cartesian3, Cartesian4, Matrix3, Matrix4, PerspectiveFrustum, SceneMode, SceneTransforms, type Scene } from 'cesium'
import type { FarTarget } from '../lagrange'
import type { Globe } from '../map/useGlobe'
import { nasaModelFor } from '../shape/nasaModels'
import { arc, rotate } from '../map/followCamera'
import { trackGap } from '../orbitPath'
import { CraftModel } from './craftModel'
import { earthPose, modelRadius, type CraftPose } from './craftPose'
import { farModelFor } from './farModels'
import { flyingAttitude } from './flyingPositions'
import { SatelliteCamera } from './satelliteCamera'

/** The model takes over from the icon once its radius is this many pixels, so that thin ones can be made out too. */
const SHOW_PX = 34
const HIDE_PX = 30
/** The file loads a few zoom steps before that, so nobody downloads a model without coming near it. */
const LOAD_PX = 6
const RETRY_MS = 15_000
/** Closest the camera gets, in model radii: the model then fills the view. */
const CLOSEST = 1.7
/** Without Follow, zooming goes to the satellite when it happens this close (px) to it, and otherwise to the ground. */
const REACH_PX = 60

/** The craft's model as drawn in the last frame. */
export type ModelView = {
  /** It stands in for the icon. */
  shown: boolean
  /** Its radius on screen, in CSS pixels. */
  pixels: number
}

type CloseUpOptions = {
  selectedId: number
  /** The satellite's platform, for the models that stand for a whole platform. */
  bus: string | null | undefined
  farTarget: FarTarget | null
  farTargetRef: MutableRefObject<FarTarget | null>
  following: boolean
  /** Set while the Follow camera is still on its way to the satellite. */
  followFlyingRef: MutableRefObject<boolean>
  pickingRef: MutableRefObject<boolean>
  satellitePositionAt: (result: Cartesian3, offsetMs?: number) => Cartesian3 | null
  currentAnimationTimestamp: () => number
}

/** From this size (px) on, a planet between the camera and the craft makes the camera rise over it, this fast (radians per second). */
const CLEAR_PX = 1
const CLEAR_RATE = 2.5

/** Whether the planet a craft orbits hides it from a camera held to it, or has the camera inside. */
function planetBetween({ camera }: Scene, { planetRadius, clearance }: CraftPose, up: Cartesian3) {
  if (!planetRadius) return false
  const center = Cartesian3.multiplyByScalar(up, -(planetRadius + clearance), new Cartesian3())
  const along = Math.min(1, Math.max(0, Cartesian3.dot(center, camera.position) / Cartesian3.magnitudeSquared(camera.position)))
  return Cartesian3.distance(center, Cartesian3.multiplyByScalar(camera.position, along, new Cartesian3())) < planetRadius * 1.005
}

const scratchPixels = new Cartesian2()

function pixelsPerMetre({ camera, canvas }: Scene, distance: number) {
  if (!(camera.frustum instanceof PerspectiveFrustum) || !canvas.clientWidth || !(distance > 0)) return 0
  return 1 / camera.frustum.getPixelDimensions(canvas.clientWidth, canvas.clientHeight, distance, 1, scratchPixels).y
}

const scratchClip = new Cartesian4()

/** Clears the orbit line around the model, which `offset` (from the camera, in the axes it is held in) and `radius` place. */
function clearTrack({ camera, drawingBufferWidth: width, drawingBufferHeight: height }: Scene, offset: Cartesian3, held: boolean, radius: number) {
  const [right, up, direction] = held ? [camera.right, camera.up, camera.direction] : [camera.rightWC, camera.upWC, camera.directionWC]
  const clip = Cartesian4.fromElements(Cartesian3.dot(offset, right), Cartesian3.dot(offset, up), -Cartesian3.dot(offset, direction), 1, scratchClip)
  Matrix4.multiplyByVector(camera.frustum.projectionMatrix, clip, clip)
  if (clip.w > 0) Cartesian3.fromElements((clip.x / clip.w + 1) / 2 * width, (clip.y / clip.w + 1) / 2 * height, radius, trackGap)
}

/**
 * Shows the selected craft's NASA 3D model in place of its icon once the camera is close enough to make it out,
 * around Earth and in the far views, and lets the camera get there: near Earth, zooming in goes to the satellite.
 */
export function useCloseUp(globe: Globe, options: CloseUpOptions) {
  const { viewerRef, globeEl, farCameraRef, lagrangeSceneRef, deepSceneRef, starLabelsRef, globeAttempt, globeReady } = globe
  const latest = useRef(options)
  latest.current = options
  const { selectedId, bus, farTarget } = options
  const farId = farTarget?.kind === 'deep' || farTarget?.kind === 'spacecraft' ? farTarget.id : null
  const source = farId !== null ? farModelFor(farId) : farTarget ? null : nasaModelFor(selectedId, bus)
  const cameraRef = useRef<SatelliteCamera | null>(null)
  const viewRef = useRef<ModelView>({ shown: false, pixels: 0 })

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !globeReady || !source) return
    const { scene } = viewer
    const { camera } = scene
    let model: CraftModel | null = null
    let failedAt = -Infinity
    let lastRadius: number | null = null
    let lastFrame = performance.now()
    const attitude = new Matrix3()

    const poseNow = (): CraftPose | null => {
      const { farTargetRef, satellitePositionAt, currentAnimationTimestamp } = latest.current
      const time = currentAnimationTimestamp()
      const target = farTargetRef.current
      if (!farCameraRef.current?.engaged) return target ? null : earthPose(satellitePositionAt, time)
      if (target?.kind === 'deep') return deepSceneRef.current?.poseOf(target.id, time) ?? null
      return target?.kind === 'spacecraft' ? lagrangeSceneRef.current?.poseOf(target, time) ?? null : null
    }

    const stop = scene.preRender.addEventListener(() => {
      const view = viewRef.current
      trackGap.z = 0
      const pose = scene.mode === SceneMode.SCENE3D ? poseNow() : null
      if (starLabelsRef.current) starLabelsRef.current.beyond = 0
      if (!pose) {
        model?.hide()
        view.shown = false
        return
      }
      const radius = modelRadius(pose.clearance)
      const farCamera = farCameraRef.current
      const held = cameraRef.current?.engaged || (farCamera?.engaged && !farCamera.flying)
      const now = performance.now()
      const seconds = Math.min(0.1, (now - lastFrame) / 1000)
      lastFrame = now
      if (held) {
        // Its size goes with its height, which changes along the orbit; the camera backs off to match, so it looks the same.
        if (view.shown && lastRadius) Cartesian3.multiplyByScalar(camera.position, radius / lastRadius, camera.position)
        const range = Cartesian3.magnitude(camera.position)
        if (range > 0 && range < CLOSEST * radius) Cartesian3.multiplyByScalar(camera.position, CLOSEST * radius / range, camera.position)
      }
      if (held && pose.planetRadius && radius * pixelsPerMetre(scene, Cartesian3.magnitude(camera.position)) > CLEAR_PX) {
        const up = Matrix4.multiplyByPointAsVector(camera.inverseTransform, pose.up, new Cartesian3())
        Cartesian3.normalize(up, up)
        if (planetBetween(scene, pose, up)) {
          const away = Cartesian3.normalize(camera.position, new Cartesian3())
          const turn = arc(away, up, Math.min(1, CLEAR_RATE * seconds / Math.max(1e-3, Cartesian3.angleBetween(away, up))))
          for (const vector of [camera.position, camera.direction, camera.up, camera.right]) rotate(turn, vector, vector)
        }
      }
      lastRadius = radius
      // While the camera is held to the craft, its place in the world still dates from the frame before.
      const distance = held ? Cartesian3.magnitude(camera.position) : Cartesian3.distance(camera.positionWC, pose.position)
      view.pixels = radius * pixelsPerMetre(scene, distance)
      if (!model && view.pixels > LOAD_PX && performance.now() - failedAt > RETRY_MS) model = new CraftModel(scene, source)
      if (model?.failed) {
        model.destroy()
        model = null
        failedAt = performance.now()
      }
      view.shown = Boolean(model?.ready) && view.pixels > (view.shown ? HIDE_PX : SHOW_PX)
      if (view.shown) {
        model?.place(pose.position, flyingAttitude(pose, source, attitude), radius, pose.sun)
        if (starLabelsRef.current) starLabelsRef.current.beyond = distance + radius
        const offset = held ? Cartesian3.negate(camera.position, new Cartesian3()) : Cartesian3.subtract(pose.position, camera.positionWC, new Cartesian3())
        clearTrack(scene, offset, Boolean(held), view.pixels * scene.drawingBufferHeight / scene.canvas.clientHeight)
      } else model?.hide()
    })
    return () => {
      stop()
      model?.destroy()
      trackGap.z = 0
      viewRef.current.shown = false
      if (starLabelsRef.current) starLabelsRef.current.beyond = 0
    }
  }, [source, selectedId, farId, viewerRef, globeAttempt, globeReady, farCameraRef, lagrangeSceneRef, deepSceneRef, starLabelsRef])

  // Near Earth, a camera of its own takes the visitor to the satellite.
  const hasModel = Boolean(source) && !farTarget
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !globeReady || !hasModel) return
    const { scene } = viewer
    cameraRef.current = new SatelliteCamera(scene.camera)
    const satellite = new Cartesian3()
    const stop = scene.preRender.addEventListener(() => {
      const near = cameraRef.current
      if (!near?.engaged) return
      // The far view has taken the camera over from it: start afresh rather than let go of what it no longer holds.
      if (farCameraRef.current?.engaged) return void (cameraRef.current = new SatelliteCamera(scene.camera))
      if (latest.current.satellitePositionAt(satellite)) near.step(satellite)
    })
    return () => {
      stop()
      if (!viewer.isDestroyed() && !farCameraRef.current?.engaged) cameraRef.current?.release()
      cameraRef.current = null
    }
  }, [hasModel, selectedId, viewerRef, globeAttempt, globeReady, farCameraRef])

  /** Call before zooming in, at `point` on the canvas (its centre if left out): from here on, zooming goes to the satellite. */
  const approach = useCallback((point?: { x: number; y: number }) => {
    const { following, followFlyingRef, farTargetRef, pickingRef, satellitePositionAt } = latest.current
    const scene = viewerRef.current?.scene
    const near = cameraRef.current
    if (!scene || !near || near.engaged || pickingRef.current || farTargetRef.current || farCameraRef.current?.engaged ||
      followFlyingRef.current || scene.mode !== SceneMode.SCENE3D) return
    const satellite = satellitePositionAt(new Cartesian3())
    if (!satellite) return
    // Behind Earth or out of view, its marker is hidden.
    if (globeEl.current?.parentElement?.querySelector<HTMLElement>('.spacecraft-marker')?.hidden !== false) return
    if (!following) {
      const place = SceneTransforms.worldToWindowCoordinates(scene, satellite)
      const { clientWidth, clientHeight } = scene.canvas
      if (!place || Math.hypot(place.x - (point?.x ?? clientWidth / 2), place.y - (point?.y ?? clientHeight / 2)) > REACH_PX) return
    }
    near.attach(satellite)
  }, [viewerRef, globeEl, farCameraRef])

  const release = useCallback(() => cameraRef.current?.release(), [])
  /** Whether moving the map now turns the view around the satellite, rather than away from it. */
  const turning = useCallback(() => Boolean(cameraRef.current?.engaged && viewRef.current.shown), [])

  useEffect(() => {
    const wrap = globeEl.current?.parentElement
    const canvas = viewerRef.current?.scene.canvas
    if (!wrap || !canvas || !hasModel) return
    const onMap = (event: Event) => event.target === canvas || (event.target instanceof Element && Boolean(event.target.closest('.spacecraft-marker')))
    const at = (x: number, y: number) => {
      const box = canvas.getBoundingClientRect()
      return { x: x - box.left, y: y - box.top }
    }
    const wheel = (event: WheelEvent) => {
      if (event.deltaY < 0 && onMap(event)) approach(at(event.clientX, event.clientY))
    }
    const pinch = ({ touches: [a, b] }: TouchEvent) => {
      if (a && b && [a, b].every((touch) => touch.target === canvas || (touch.target as Element).closest?.('.spacecraft-marker'))) {
        approach(at((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2))
      }
    }
    // Until the model shows, dragging turns the globe as ever.
    const press = (event: PointerEvent) => { if (onMap(event) && !turning()) release() }
    const controller = new AbortController()
    const settings = { capture: true, passive: true, signal: controller.signal }
    wrap.addEventListener('wheel', wheel, settings)
    wrap.addEventListener('touchstart', pinch, settings)
    wrap.addEventListener('pointerdown', press, settings)
    return () => controller.abort()
  }, [hasModel, approach, release, turning, globeEl, viewerRef, globeAttempt, globeReady])

  return { cameraRef, viewRef, approach, release, turning }
}

export type CloseUp = ReturnType<typeof useCloseUp>
