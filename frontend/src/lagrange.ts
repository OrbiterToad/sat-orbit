import {
  Cartesian2, Cartesian3, Color, HeadingPitchRange, JulianDate, LabelCollection, LabelStyle, Material, Math as CesiumMath,
  Matrix3, Matrix4, PointPrimitiveCollection, PolylineCollection, Simon1994PlanetaryPositions, TimeInterval, Transforms,
  type Camera, type Label, type PointPrimitive, type Polyline, type Scene,
} from 'cesium'
import { orbitColors } from './orbitPath'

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
export type FarTarget = { kind: 'spacecraft'; id: number } | { kind: 'point'; point: LagrangeClass | 'both' }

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

const kmToCartesian = (km: number[], result = new Cartesian3()) => Cartesian3.fromElements(km[0] * 1000, km[1] * 1000, km[2] * 1000, result)

const colors = {
  selected: Color.fromCssColorString('#dafa74'),
  spacecraft: Color.fromCssColorString('#9fc4e8'),
  point: Color.fromCssColorString('#f2c16b'),
  earth: Color.fromCssColorString('#6fb7ff'),
  halo: Color.fromCssColorString('#b5bfcb'),
  outline: Color.fromCssColorString('#071018'),
}
const labelFont = '500 13px DM Sans, sans-serif'

type SceneData = {
  list: LagrangeSpacecraft[]
  trajectories: Map<number, RotatingSeries>
  points: Partial<Record<LagrangeClass, RotatingSeries>>
  halos: Partial<Record<LagrangeClass, HaloOrbit>>
  selectedId: number | null
  showHalos: boolean
}

/**
 * Draws Earth, L1, L2, Lagrange spacecraft and simulated halos in the Sun–Earth rotating frame.
 * Geometry is built once in rotating-frame metres; each frame only the collections' model matrix
 * (rotating → Earth-fixed) and the moving markers change.
 */
export class LagrangeScene {
  private readonly lines = new PolylineCollection()
  private readonly markers = new PointPrimitiveCollection()
  private readonly labels = new LabelCollection()
  private readonly rotation = new Matrix3()
  readonly modelMatrix = new Matrix4()
  private data: SceneData = { list: [], trajectories: new Map(), points: {}, halos: {}, selectedId: null, showHalos: true }
  private moving: { id: number; series: RotatingSeries; point: PointPrimitive; label: Label }[] = []
  private pointMarkers: { name: LagrangeClass; point: PointPrimitive; label: Label }[] = []
  private haloMarkers: { halo: HaloOrbit; point: PointPrimitive }[] = []
  private selectedPath: { past: Polyline; upcoming: Polyline; series: RotatingSeries; split: number } | null = null

  constructor(private readonly scene: Scene) {
    for (const collection of [this.lines, this.markers, this.labels]) {
      collection.show = false
      scene.primitives.add(collection)
    }
  }

  set show(value: boolean) {
    this.lines.show = this.markers.show = this.labels.show = value
  }

  get show() {
    return this.markers.show
  }

  setData(data: SceneData) {
    this.data = data
    this.lines.removeAll()
    this.markers.removeAll()
    this.labels.removeAll()
    this.moving = []
    this.pointMarkers = []
    this.haloMarkers = []
    this.selectedPath = null
    const label = (text: string, position: Cartesian3, color: Color, id?: unknown) => this.labels.add({
      text, position, id, font: labelFont, fillColor: color, outlineColor: colors.outline, outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, -10), disableDepthTestDistance: Number.POSITIVE_INFINITY,
    })

    this.markers.add({ position: Cartesian3.ZERO, pixelSize: 9, color: colors.earth, outlineColor: colors.outline, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY })
    label('Earth', Cartesian3.ZERO, colors.earth)

    for (const name of ['L1', 'L2'] as const) {
      const series = data.points[name]
      const start = series?.positions[0]
      if (!start) continue
      const position = kmToCartesian(start)
      this.pointMarkers.push({
        name,
        point: this.markers.add({ position, pixelSize: 7, color: Color.TRANSPARENT, outlineColor: colors.point, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY }),
        label: label(name, position, colors.point),
      })
    }

    if (data.showHalos) {
      for (const halo of Object.values(data.halos)) {
        if (!halo) continue
        this.lines.add({
          positions: halo.rotating_km.map((km) => kmToCartesian(km)),
          width: 1.5,
          material: Material.fromType('PolylineDash', { color: colors.halo.withAlpha(0.55), dashLength: 18 }),
        })
        this.haloMarkers.push({ halo, point: this.markers.add({ position: kmToCartesian(halo.rotating_km[0]), pixelSize: 6, color: Color.TRANSPARENT, outlineColor: colors.halo, outlineWidth: 1.5, disableDepthTestDistance: Number.POSITIVE_INFINITY }) })
      }
    }

    for (const spacecraft of data.list) {
      const series = data.trajectories.get(spacecraft.id)
      if (!series?.positions.length) continue
      const selected = spacecraft.id === data.selectedId
      if (selected) {
        const style = (color: string, dashed: boolean) => dashed
          ? Material.fromType('PolylineDash', { color: Color.fromCssColorString(color), dashLength: 14 })
          : Material.fromType('Color', { color: Color.fromCssColorString(color) })
        this.selectedPath = {
          past: this.lines.add({ positions: [], width: 2, material: style(orbitColors.past, true) }),
          upcoming: this.lines.add({ positions: [], width: 2.5, material: style(orbitColors.upcoming, false) }),
          series,
          split: -1,
        }
      } else {
        this.lines.add({ positions: series.positions.map((km) => kmToCartesian(km)), width: 1, material: Material.fromType('Color', { color: colors.spacecraft.withAlpha(0.28) }) })
      }
      const id = { lagrangeId: spacecraft.id }
      this.moving.push({
        id: spacecraft.id,
        series,
        point: this.markers.add({
          id, position: kmToCartesian(series.positions[0]), pixelSize: selected ? 11 : 7,
          color: selected ? colors.selected : colors.spacecraft, outlineColor: colors.outline, outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        }),
        label: label(spacecraft.name, kmToCartesian(series.positions[0]), selected ? colors.selected : colors.spacecraft, id),
      })
    }
    this.scene.requestRender()
  }

  /** Move markers to `time` and orient everything for that moment. */
  update(time: number) {
    rotatingToFixed(time, this.rotation)
    Matrix4.fromRotationTranslation(this.rotation, Cartesian3.ZERO, this.modelMatrix)
    this.lines.modelMatrix = this.markers.modelMatrix = this.labels.modelMatrix = this.modelMatrix
    for (const marker of this.moving) {
      const position = interpolateSeries(marker.series, time)
      marker.point.show = marker.label.show = Boolean(position)
      if (!position) continue
      marker.point.position = kmToCartesian(position, marker.point.position)
      marker.label.position = marker.point.position
    }
    for (const marker of this.pointMarkers) {
      const series = this.data.points[marker.name]
      const position = series && interpolateSeries(series, time)
      if (position) marker.label.position = marker.point.position = kmToCartesian(position)
    }
    for (const { halo, point } of this.haloMarkers) {
      // The simulated halo has no real phase; loop the clock over one period.
      const period = halo.period_seconds * 1000
      const phase = ((time % period) + period) % period / period
      const index = Math.min(halo.rotating_km.length - 1, Math.round(phase * (halo.rotating_km.length - 1)))
      point.position = kmToCartesian(halo.rotating_km[index])
    }
    const path = this.selectedPath
    if (path) {
      const { times, positions } = path.series
      let split = times.findIndex((sample) => sample > time)
      if (split === -1) split = times.length
      if (split !== path.split) {
        path.split = split
        const now = interpolateSeries(path.series, time)
        const past = positions.slice(0, split).map((km) => kmToCartesian(km))
        const upcoming = positions.slice(split).map((km) => kmToCartesian(km))
        if (now) {
          past.push(kmToCartesian(now))
          upcoming.unshift(kmToCartesian(now))
        }
        path.past.positions = past.length > 1 ? past : []
        path.upcoming.positions = upcoming.length > 1 ? upcoming : []
      }
    }
  }

  /** Local (rotating-frame, km) position of a spacecraft or point at `time`. */
  positionOf(target: FarTarget, time: number): number[] | null {
    if (target.kind === 'spacecraft') {
      const series = this.data.trajectories.get(target.id)
      return series ? interpolateSeries(series, time) : null
    }
    if (target.point === 'both') return [0, 0, 0]
    const series = this.data.points[target.point]
    return series ? interpolateSeries(series, time) : null
  }

  destroy() {
    if (this.scene.isDestroyed()) return
    for (const collection of [this.lines, this.markers, this.labels]) this.scene.primitives.remove(collection)
  }
}

const scratchLocal = { position: new Cartesian3(), direction: new Cartesian3(), up: new Cartesian3(), right: new Cartesian3() }
const scratchFocus = new Cartesian3()
const scratchTranslation = new Cartesian3()

/** Inverse of Cesium's heading/pitch/range offset, for a camera position relative to the focus. */
function headingPitchOf(offset: Cartesian3) {
  const range = Cartesian3.magnitude(offset) || 1
  const pitch = -Math.asin(CesiumMath.clamp(offset.z / range, -1, 1))
  const heading = Math.atan2(offset.y, -offset.x) + CesiumMath.PI_OVER_TWO
  return { heading, pitch, range }
}

/**
 * Keeps the camera in the Sun–Earth rotating frame around a moving focus, and flies between
 * distances spanning several orders of magnitude by interpolating the range logarithmically.
 */
export class FarCamera {
  private flight: { start: number; duration: number; from: number[]; to: () => number[] | null; range: [number, number]; heading: [number, number]; pitch: [number, number]; release: boolean } | null = null
  private focus: number[] = [0, 0, 0]
  private readonly transform = new Matrix4()
  private active = false

  constructor(private readonly camera: Camera) {}

  get flying() {
    return Boolean(this.flight)
  }

  /** True while the camera is attached to the rotating frame (including the flight home). */
  get engaged() {
    return this.active
  }

  /** Start a flight from the current camera to `target` (rotating-frame km), ending at `range` metres. */
  flyTo(target: () => number[] | null, range: number, rotation: Matrix3, duration: number, releaseAtEnd = false) {
    const from = this.active ? this.focus : [0, 0, 0]
    this.setTransform(from, rotation, false)
    const start = headingPitchOf(this.camera.position)
    this.flight = {
      start: performance.now(),
      duration,
      from: [...from],
      to: target,
      range: [Math.max(1, start.range), range],
      heading: [start.heading, releaseAtEnd ? start.heading : 0],
      pitch: [start.pitch, CesiumMath.toRadians(releaseAtEnd ? -90 : -62)],
      release: releaseAtEnd,
    }
    this.active = true
  }

  /** Fly back towards Earth, then hand the camera back to the ordinary Earth-fixed controls. */
  flyHome(rotation: Matrix3, duration: number) {
    if (!this.active) return
    this.flyTo(() => [0, 0, 0], 25_000_000, rotation, duration, true)
  }

  /** Call every frame with the current rotating → fixed rotation. Returns false once released. */
  update(rotation: Matrix3, target: () => number[] | null) {
    if (!this.active) return false
    const { flight, camera } = this
    if (flight) {
      const progress = flight.duration <= 0 ? 1 : Math.min(1, (performance.now() - flight.start) / flight.duration)
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2
      const to = flight.to() ?? flight.from
      const focus = flight.from.map((value, axis) => value + (to[axis] - value) * eased)
      const range = Math.exp(Math.log(flight.range[0]) + (Math.log(flight.range[1]) - Math.log(flight.range[0])) * eased)
      const headingDelta = CesiumMath.negativePiToPi(flight.heading[1] - flight.heading[0])
      const heading = flight.heading[0] + headingDelta * eased
      const pitch = flight.pitch[0] + (flight.pitch[1] - flight.pitch[0]) * eased
      this.focus = focus
      this.computeTransform(focus, rotation)
      camera.lookAtTransform(this.transform, new HeadingPitchRange(heading, pitch, range))
      if (progress >= 1) {
        this.flight = null
        if (flight.release) {
          this.release()
          return false
        }
      }
      return true
    }
    const focus = target()
    if (focus) this.setTransform(focus, rotation, true)
    return true
  }

  /** Return the camera to the ordinary Earth-fixed controls immediately. */
  release() {
    this.flight = null
    this.active = false
    this.camera.lookAtTransform(Matrix4.IDENTITY)
  }

  private computeTransform(focus: number[], rotation: Matrix3) {
    const local = Cartesian3.fromElements(focus[0] * 1000, focus[1] * 1000, focus[2] * 1000, scratchFocus)
    const translation = Matrix3.multiplyByVector(rotation, local, scratchTranslation)
    return Matrix4.fromRotationTranslation(rotation, translation, this.transform)
  }

  /** Move the frame origin while keeping the camera's pose relative to it. */
  private setTransform(focus: number[], rotation: Matrix3, keepLocalPose: boolean) {
    const { camera } = this
    const pose = keepLocalPose ? {
      position: Cartesian3.clone(camera.position, scratchLocal.position),
      direction: Cartesian3.clone(camera.direction, scratchLocal.direction),
      up: Cartesian3.clone(camera.up, scratchLocal.up),
      right: Cartesian3.clone(camera.right, scratchLocal.right),
    } : null
    this.focus = focus
    const transform = this.computeTransform(focus, rotation)
    camera.lookAtTransform(transform)
    if (pose) {
      Cartesian3.clone(pose.position, camera.position)
      Cartesian3.clone(pose.direction, camera.direction)
      Cartesian3.clone(pose.up, camera.up)
      Cartesian3.clone(pose.right, camera.right)
    }
  }
}

export function formatDistance(km: number) {
  if (km >= 1e6) return `${(km / 1e6).toFixed(km >= 1e7 ? 1 : 2)} million km`
  return `${Math.round(km).toLocaleString('en-US')} km`
}
