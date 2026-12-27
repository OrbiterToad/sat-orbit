import { formatNumber } from './format'
import {
  Cartesian3, HeadingPitchRange, JulianDate, Math as CesiumMath,
  Matrix3, Matrix4, Simon1994PlanetaryPositions, TimeInterval, Transforms,
  type Camera, type Scene,
} from 'cesium'

export type LagrangeClass = 'L1' | 'L2'
export type LagrangeSpacecraft = {
  id: number
  name: string
  cospar_id: string | null
  aliases: string
  classification: LagrangeClass
  reference_distance_km?: number
  distance_from_earth_km?: number
}
export type LagrangeList = {
  status: 'ready' | 'discovering' | 'refreshing'
  discovered_at: string | null
  progress: { checked: number; total: number } | null
  spacecraft: LagrangeSpacecraft[]
}
export type LagrangeTrajectory = {
  id: number
  start: string
  end: string
  fetched_at: string
  cache_stale: boolean
  times: string[]
  rotating_km: number[][]
  speed_km_s: number[]
}
export type LagrangePoints = { start: string; end: string; fetched_at: string; points: Record<LagrangeClass, { times: string[]; rotating_km: number[][] }> }
export type HaloOrbit = {
  libration_point: LagrangeClass
  label: string
  period_seconds: number
  closed: boolean
  closure_error_km: number
  rotating_km: number[][]
}
export type FarTarget =
  | { kind: 'spacecraft'; id: number }
  | { kind: 'point'; point: LagrangeClass | 'both' }
  | { kind: 'deep'; id: number }
  | { kind: 'preset'; preset: 'inner' | 'outer' | 'heliosphere' }
  | { kind: 'planet'; planet: string }
  /** A lander or rover at a fixed landing site (see far/surfaceSites), by its siteId. */
  | { kind: 'site'; site: string }
export const isLagrangeTarget = (target: FarTarget | null): target is Extract<FarTarget, { kind: 'spacecraft' | 'point' }> =>
  target?.kind === 'spacecraft' || target?.kind === 'point'
export const isDeepTarget = (target: FarTarget | null): target is Extract<FarTarget, { kind: 'deep' | 'preset' | 'planet' | 'site' }> =>
  target?.kind === 'deep' || target?.kind === 'preset' || target?.kind === 'planet' || target?.kind === 'site'

/** A time series in the Sun–Earth rotating frame, prepared for interpolation. */
export type RotatingSeries = { times: number[]; positions: number[][] }

export const toSeries = (times: string[], positions: number[][]): RotatingSeries =>
  ({ times: times.map((time) => Date.parse(time)), positions })

export function interpolateSeries({ times, positions }: RotatingSeries, time: number): number[] | null {
  if (!times.length || time < times[0] || time > times[times.length - 1]) return null
  let low = 0
  let high = times.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (times[middle] <= time) low = middle
    else high = middle
  }
  if (high === low) return positions[low]
  const fraction = (time - times[low]) / (times[high] - times[low])
  return positions[low].map((value, axis) => value + (positions[high][axis] - value) * fraction)
}

const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const magnitude = (a: number[]) => Math.hypot(a[0], a[1], a[2])
export const distanceBetween = distance

const obliquity = CesiumMath.toRadians(23.43928)
const eclipticPole = new Cartesian3(0, -Math.sin(obliquity), Math.cos(obliquity))
const scratchSun = new Cartesian3()
const scratchX = new Cartesian3()
const scratchY = new Cartesian3()
const scratchZ = new Cartesian3()
const scratchInertial = new Matrix3()
const scratchFixed = new Matrix3()
let icrfPreloadStarted = false

/** Start loading Cesium's Earth-orientation data so ICRF → Earth-fixed is exact rather than approximate. */
export function preloadEarthOrientation(scene: Scene) {
  if (icrfPreloadStarted) return
  icrfPreloadStarted = true
  const now = JulianDate.now()
  const interval = new TimeInterval({ start: JulianDate.addDays(now, -400, new JulianDate()), stop: JulianDate.addDays(now, 400, new JulianDate()) })
  void Transforms.preloadIcrfFixed(interval).then(() => scene.requestRender()).catch(() => undefined)
}

/**
 * Rotation from the Sun–Earth rotating frame (x: Sun → Earth, z: ecliptic north) to Cesium's Earth-fixed frame.
 * The Sun direction uses the same model as Cesium's own Sun, so lighting and the frame agree.
 */
export function rotatingToFixed(time: number, result: Matrix3) {
  const julian = JulianDate.fromDate(new Date(time))
  const sun = Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(julian, scratchSun)
  const x = Cartesian3.normalize(Cartesian3.negate(sun, scratchX), scratchX)
  const y = Cartesian3.normalize(Cartesian3.cross(eclipticPole, x, scratchY), scratchY)
  const z = Cartesian3.cross(x, y, scratchZ)
  Matrix3.fromArray([x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z], 0, scratchInertial)
  const icrf = Transforms.computeIcrfToFixedMatrix(julian, scratchFixed) ?? Transforms.computeTemeToPseudoFixedMatrix(julian, scratchFixed)
  return Matrix3.multiply(icrf, scratchInertial, result)
}

const scratchLocal = { position: new Cartesian3(), direction: new Cartesian3(), up: new Cartesian3(), right: new Cartesian3() }
const scratchTranslation = new Cartesian3()

/** Inverse of Cesium's heading/pitch/range offset, for a camera position relative to the focus. */
function headingPitchOf(offset: Cartesian3) {
  const range = Cartesian3.magnitude(offset) || 1
  const pitch = -Math.asin(CesiumMath.clamp(offset.z / range, -1, 1))
  const heading = Math.atan2(offset.y, -offset.x) + CesiumMath.PI_OVER_TWO
  return { heading, pitch, range }
}

/** A camera reference frame: world (Earth-fixed, m) = origin + rotation · local (km × 1000). */
export type CameraFrame = { rotation: Matrix3; origin: Cartesian3 }
const scratchWorld = new Cartesian3()
const scratchInverse = new Matrix3()

function toWorld(frame: CameraFrame, local: number[], result: Cartesian3) {
  Cartesian3.fromElements(local[0] * 1000, local[1] * 1000, local[2] * 1000, result)
  Matrix3.multiplyByVector(frame.rotation, result, result)
  return Cartesian3.add(frame.origin, result, result)
}

function toLocal(frame: CameraFrame, world: Cartesian3) {
  const offset = Cartesian3.subtract(world, frame.origin, new Cartesian3())
  const local = Matrix3.multiplyByVector(Matrix3.transpose(frame.rotation, scratchInverse), offset, offset)
  return [local.x / 1000, local.y / 1000, local.z / 1000]
}

/** Quintic easing joins overlapping camera moves with continuous speed and acceleration. */
function easeFlight(progress: number, start: number, end: number) {
  const t = CesiumMath.clamp((progress - start) / (end - start), 0, 1)
  return t ** 3 * (10 + t * (-15 + 6 * t))
}

/**
 * Keeps the camera attached to a non-Earth-fixed frame (Sun–Earth rotating, or Sun-centred inertial)
 * around a moving focus. Flights zoom out, cross, then zoom in, interpolating range logarithmically
 * so the camera can travel from a few thousand km to hundreds of AU smoothly.
 */
export class FarCamera {
  private flight: {
    start: number; duration: number; /** Null when the camera already looks at its target. */ from: number[] | null
    logRange: [number, number, number]; heading: [number, number]; pitch: [number, number]; release: boolean
  } | null = null
  private focus: number[] = [0, 0, 0]
  private frame: CameraFrame | null = null
  private readonly transform = new Matrix4()
  private active = false

  /** Set while riding along with a craft: it is then exactly at the camera's focus. */
  riding = false

  constructor(private readonly camera: Camera) {}

  get flying() {
    return Boolean(this.flight)
  }

  /** True while the camera is attached to a far frame (including the flight home). */
  get engaged() {
    return this.active
  }

  /** The current focus, re-expressed in `frame`; Earth's centre when not engaged. */
  private focusIn(frame: CameraFrame) {
    if (!this.active || !this.frame) return toLocal(frame, Cartesian3.ZERO)
    return toLocal(frame, toWorld(this.frame, this.focus, scratchWorld))
  }

  /**
   * Start a flight from the current camera to `target` (frame km), ending at `range` metres. `view`, a
   * direction in frame axes, ends the flight looking from that side, such as straight down onto a rover.
   */
  flyTo(target: number[], range: number, frame: CameraFrame, duration: number, releaseAtEnd = false, view?: number[]) {
    const end = view ? headingPitchOf(Cartesian3.fromArray(view)) : null
    const from = this.focusIn(frame)
    this.setTransform(from, frame, false)
    const start = headingPitchOf(this.camera.position)
    const travel = Math.hypot(target[0] - from[0], target[1] - from[1], target[2] - from[2]) * 1000
    const startRange = Math.max(1, start.range)
    this.flight = {
      start: performance.now(),
      duration,
      from,
      // Zoom out far enough to see both ends, travel, then zoom in.
      logRange: [Math.log(startRange), Math.log(Math.max(startRange, range, travel * 1.6)), Math.log(range)],
      heading: [start.heading, end ? end.heading : releaseAtEnd ? start.heading : 0],
      pitch: [start.pitch, end ? end.pitch : CesiumMath.toRadians(releaseAtEnd ? -90 : -62)],
      release: releaseAtEnd,
    }
    this.active = true
  }

  /**
   * Ease back to `range` metres from the craft the camera already rides with, seen from `view`. The view is taken in the
   * riding frame's own axes, so it doesn't matter how far craft and axes have moved through space since the last frame.
   */
  recentre(range: number, duration: number, view: number[]) {
    const start = headingPitchOf(this.camera.position)
    const end = headingPitchOf(Cartesian3.fromArray(view))
    this.flight = {
      start: performance.now(), duration, from: null,
      logRange: [Math.log(Math.max(1, start.range)), Math.log(Math.max(start.range, range)), Math.log(range)],
      heading: [start.heading, end.heading], pitch: [start.pitch, end.pitch], release: false,
    }
  }

  /**
   * Fly back towards Earth, then hand the camera back to the ordinary Earth-fixed controls. Ends straight above `over`
   * (world metres, `distance` from Earth's centre) when given.
   */
  flyHome(frame: CameraFrame, duration: number, over?: { position: Cartesian3; distance: number } | null) {
    if (!this.active) return
    const earth = toLocal(frame, Cartesian3.ZERO)
    const view = over ? toLocal(frame, over.position).map((value, axis) => value - earth[axis]) : undefined
    this.flyTo(earth, over?.distance ?? 25_000_000, frame, duration, true, view)
  }

  /** Attach to `frame` around `focus` without moving the camera (used when zooming far out). */
  attach(focus: number[], frame: CameraFrame) {
    this.flight = null
    this.setTransform(focus, frame, false)
    this.active = true
  }

  /** Call every frame with the current frame. Returns false once released. */
  update(frame: CameraFrame, target: () => number[] | null) {
    if (!this.active) return false
    const { flight, camera } = this
    const focusAtTime = target()
    if (flight) {
      const progress = flight.duration <= 0 ? 1 : Math.min(1, (performance.now() - flight.start) / flight.duration)
      if (!focusAtTime) return true
      // Start panning as the pullback eases to a stop. Finish centering before narrowing the view.
      const centeredAt = 0.64
      const pullback = easeFlight(progress, 0, 0.45)
      const pan = easeFlight(progress, 0.34, centeredAt)
      const approach = easeFlight(progress, centeredAt, 1)
      const [r0, rMid, r1] = flight.logRange
      const logRange = r0 + (rMid - r0) * pullback + (r1 - rMid) * approach
      const { from } = flight
      const focus = pan === 1 || !from ? focusAtTime : from.map((value, axis) => CesiumMath.lerp(value, focusAtTime[axis], pan))
      const overall = easeFlight(progress, 0, 1)
      const headingDelta = CesiumMath.negativePiToPi(flight.heading[1] - flight.heading[0])
      const heading = flight.heading[0] + headingDelta * overall
      const pitch = flight.pitch[0] + (flight.pitch[1] - flight.pitch[0]) * overall
      this.focus = focus
      this.frame = frame
      this.computeTransform(focus, frame)
      camera.lookAtTransform(this.transform, new HeadingPitchRange(heading, pitch, Math.exp(logRange)))
      if (progress >= 1) {
        this.flight = null
        if (flight.release) {
          this.release()
          return false
        }
      }
      return true
    }
    this.setTransform(focusAtTime ?? this.focus, frame, true)
    return true
  }

  /** Keep the camera between `min` and `max` metres from its focus. */
  limitRange(min: number, max: number) {
    const { position } = this.camera
    const range = Cartesian3.magnitude(position)
    if (range > 0) Cartesian3.multiplyByScalar(position, CesiumMath.clamp(range, min, max) / range, position)
  }

  /** Return the camera to the ordinary Earth-fixed controls immediately, keeping its position. */
  release() {
    this.flight = null
    this.active = false
    this.frame = null
    this.camera.lookAtTransform(Matrix4.IDENTITY)
  }

  private computeTransform(focus: number[], frame: CameraFrame) {
    const translation = toWorld(frame, focus, scratchTranslation)
    return Matrix4.fromRotationTranslation(frame.rotation, translation, this.transform)
  }

  /** Move the frame origin while keeping the camera's pose relative to it. */
  private setTransform(focus: number[], frame: CameraFrame, keepLocalPose: boolean) {
    const { camera } = this
    const pose = keepLocalPose ? {
      position: Cartesian3.clone(camera.position, scratchLocal.position),
      direction: Cartesian3.clone(camera.direction, scratchLocal.direction),
      up: Cartesian3.clone(camera.up, scratchLocal.up),
      right: Cartesian3.clone(camera.right, scratchLocal.right),
    } : null
    this.focus = focus
    this.frame = frame
    camera.lookAtTransform(this.computeTransform(focus, frame))
    if (pose) {
      Cartesian3.clone(pose.position, camera.position)
      Cartesian3.clone(pose.direction, camera.direction)
      Cartesian3.clone(pose.up, camera.up)
      Cartesian3.clone(pose.right, camera.right)
    }
  }
}

export function formatDistance(km: number) {
  if (km >= 1e9) return `${(km / 1e9).toFixed(2)} billion km`
  if (km >= 1e6) return `${(km / 1e6).toFixed(km >= 1e7 ? 1 : 2)} million km`
  return `${formatNumber(km)} km`
}
