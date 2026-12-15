import {
  Cartesian2, Cartesian3, Color, JulianDate, LabelCollection, LabelStyle, Material, Math as CesiumMath, Matrix3, Matrix4,
  NearFarScalar, PointPrimitiveCollection, PolylineCollection, Transforms,
  type Label, type PointPrimitive, type Polyline, type Scene,
} from 'cesium'
import { createFarPath, type FarPath } from './farPath'
import { PlanetBodies } from './far/planetBodies'
import type { CameraFrame } from './lagrange'

export const AU_KM = 149_597_870.7
export const LIGHT_KM_S = 299_792.458

export type DeepSpacecraft = {
  id: number
  name: string
  cospar_id: string | null
  aliases: string
  classification: string
  distance_from_earth_km?: number
}
export type DeepList = {
  status: 'ready' | 'discovering' | 'refreshing'
  discovered_at: string | null
  progress: { checked: number; total: number } | null
  spacecraft: DeepSpacecraft[]
}
type SeriesResponse = { times: string[]; positions_km: number[][]; velocities_km_s: number[][] }
export type DeepTrajectoryResponse = SeriesResponse & { id: number; fetched_at: string; cache_stale: boolean }
export type PlanetsResponse = { fetched_at: string; planets: Record<string, SeriesResponse & { name: string }> }
export type PlanetOrbitsResponse = { orbits: Record<string, { name: string; positions_km: number[][] }> }
export type DeepPreset = 'inner' | 'outer' | 'heliosphere'

/** Heliocentric ecliptic J2000 samples with velocities, for Hermite interpolation. */
export type HelioSeries = { times: number[]; positions: number[][]; velocities: number[][] }

export const toHelioSeries = (data: SeriesResponse): HelioSeries => ({
  times: data.times.map((time) => Date.parse(time)),
  positions: data.positions_km,
  velocities: data.velocities_km_s,
})

/** Cubic Hermite interpolation using positions (km) and velocities (km/s). */
export function interpolateHelio({ times, positions, velocities }: HelioSeries, time: number): number[] | null {
  if (!times.length || time < times[0] || time > times[times.length - 1]) return null
  let low = 0
  let high = times.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (times[middle] <= time) low = middle
    else high = middle
  }
  if (low === high) return positions[low]
  const span = (times[high] - times[low]) / 1000
  const t = (time - times[low]) / (times[high] - times[low])
  const t2 = t * t
  const t3 = t2 * t
  const h00 = 2 * t3 - 3 * t2 + 1
  const h10 = t3 - 2 * t2 + t
  const h01 = -2 * t3 + 3 * t2
  const h11 = t3 - t2
  return [0, 1, 2].map((axis) => h00 * positions[low][axis] + h10 * span * velocities[low][axis] +
    h01 * positions[high][axis] + h11 * span * velocities[high][axis])
}

export function interpolateVelocity({ times, velocities }: HelioSeries, time: number): number[] | null {
  if (!times.length || time < times[0] || time > times[times.length - 1]) return null
  const index = Math.max(1, times.findIndex((sample) => sample >= time))
  const fraction = (time - times[index - 1]) / (times[index] - times[index - 1] || 1)
  return velocities[index].map((value, axis) => velocities[index - 1][axis] + (value - velocities[index - 1][axis]) * fraction)
}

const obliquity = CesiumMath.toRadians(23.43928)
const eclipticToEquatorial = Matrix3.fromArray([
  1, 0, 0,
  0, Math.cos(obliquity), Math.sin(obliquity),
  0, -Math.sin(obliquity), Math.cos(obliquity),
])
const scratchFixed = new Matrix3()

/**
 * The Sun-centred inertial frame (ecliptic J2000) expressed in Cesium's Earth-fixed world:
 * world = A(t) · (p − earth(t)), where A rotates ecliptic → equatorial (ICRF) → Earth-fixed.
 */
export function inertialFrame(time: number, earthKm: number[], result: CameraFrame): CameraFrame {
  const julian = JulianDate.fromDate(new Date(time))
  const icrf = Transforms.computeIcrfToFixedMatrix(julian, scratchFixed) ?? Transforms.computeTemeToPseudoFixedMatrix(julian, scratchFixed)
  Matrix3.multiply(icrf, eclipticToEquatorial, result.rotation)
  const earth = Cartesian3.fromElements(earthKm[0] * 1000, earthKm[1] * 1000, earthKm[2] * 1000, result.origin)
  Matrix3.multiplyByVector(result.rotation, earth, result.origin)
  Cartesian3.negate(result.origin, result.origin)
  return result
}

const kmToCartesian = (km: number[], result = new Cartesian3()) => Cartesian3.fromElements(km[0] * 1000, km[1] * 1000, km[2] * 1000, result)

const planetColors: Record<string, string> = {
  mercury: '#b9b1a6', venus: '#e8cf9a', earth: '#6fb7ff', mars: '#e08a6a', jupiter: '#d9b48c',
  saturn: '#e6d29a', uranus: '#9fe0e6', neptune: '#7d9cf0', pluto: '#c4b4a4',
}
const innerPlanets = new Set(['mercury', 'venus', 'earth', 'mars'])
const colors = {
  selected: Color.fromCssColorString('#dafa74'),
  spacecraft: Color.fromCssColorString('#9fc4e8'),
  sun: Color.fromCssColorString('#ffd36b'),
  outline: Color.fromCssColorString('#071018'),
}
const labelFont = '500 13px DM Sans, sans-serif'
// Planet orbits fade in with the camera's distance from Earth (metres): inner from ~0.05 AU, outer from ~0.5 AU.
const innerFade = [0.03 * AU_KM * 1000, 0.08 * AU_KM * 1000]
const outerFade = [0.3 * AU_KM * 1000, 0.8 * AU_KM * 1000]
const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

type DeepSceneData = {
  list: DeepSpacecraft[]
  trajectories: Map<number, HelioSeries>
  planets: Record<string, { name: string; series: HelioSeries }>
  orbits: Record<string, { name: string; positions_km: number[][] }>
  selectedId: number | null
  showPlanetOrbits: boolean
}

/**
 * Sun, planets, planetary orbits and deep-space spacecraft in heliocentric ecliptic coordinates.
 * Geometry stays in heliocentric metres; one model matrix per frame places it in Cesium's world.
 * Cesium renders relative to the eye in model space, which keeps 10¹³ m coordinates stable.
 */
export class DeepSpaceScene {
  private readonly lines = new PolylineCollection()
  private readonly markers = new PointPrimitiveCollection()
  private readonly labels = new LabelCollection()
  private readonly frame: CameraFrame = { rotation: new Matrix3(), origin: new Cartesian3() }
  private readonly modelMatrix = new Matrix4()
  private data: DeepSceneData = { list: [], trajectories: new Map(), planets: {}, orbits: {}, selectedId: null, showPlanetOrbits: true }
  private orbitLines: { key: string; line: Polyline; color: Color }[] = []
  private moving: { series: HelioSeries; point: PointPrimitive; label: Label }[] = []
  private planetMarkers: { key: string; point: PointPrimitive; label: Label; color: Color }[] = []
  private readonly bodies: PlanetBodies
  private selectedPath: { path: FarPath; series: HelioSeries } | null = null

  constructor(private readonly scene: Scene) {
    for (const collection of [this.lines, this.markers, this.labels]) {
      collection.show = false
      scene.primitives.add(collection)
    }
    this.bodies = new PlanetBodies(scene)
  }

  set show(value: boolean) {
    this.lines.show = this.markers.show = this.labels.show = value
    this.bodies.show = value
    if (this.selectedPath) this.selectedPath.path.show = value
  }

  setData(data: DeepSceneData) {
    this.data = data
    this.lines.removeAll()
    this.markers.removeAll()
    this.labels.removeAll()
    this.orbitLines = []
    this.moving = []
    this.planetMarkers = []
    this.selectedPath?.path.destroy()
    this.selectedPath = null
    const label = (text: string, position: Cartesian3, color: Color, id?: unknown) => this.labels.add({
      text, position, id, font: labelFont, fillColor: color, outlineColor: colors.outline, outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, -10), disableDepthTestDistance: Number.POSITIVE_INFINITY,
    })
    const point = (position: Cartesian3, color: Color, pixelSize: number, id?: unknown) => this.markers.add({
      id, position, pixelSize, color, outlineColor: colors.outline, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY,
    })

    point(Cartesian3.ZERO, colors.sun, 12)
    label('Sun', Cartesian3.ZERO, colors.sun)

    if (data.showPlanetOrbits) {
      for (const [key, orbit] of Object.entries(data.orbits)) {
        const color = Color.fromCssColorString(planetColors[key] ?? '#9aa7b5')
        const positions = orbit.positions_km.map((km) => kmToCartesian(km))
        positions.push(positions[0])
        this.orbitLines.push({ key, color, line: this.lines.add({ positions, width: 1, material: Material.fromType('Color', { color: color.withAlpha(0) }) }) })
      }
    }
    for (const [key, planet] of Object.entries(data.planets)) {
      const color = Color.fromCssColorString(planetColors[key] ?? '#9aa7b5')
      const start = planet.series.positions[0]
      if (!start) continue
      const marker = point(kmToCartesian(start), color, 7, { planet: key })
      const name = label(planet.name, kmToCartesian(start), color, { planet: key })
      this.moving.push({ series: planet.series, point: marker, label: name })
      this.planetMarkers.push({ key, point: marker, label: name, color })
    }
    // Only the selected spacecraft is drawn; the others would clutter the view.
    for (const spacecraft of data.list.filter((item) => item.id === data.selectedId)) {
      const series = data.trajectories.get(spacecraft.id)
      if (!series?.positions.length) continue
      const selected = spacecraft.id === data.selectedId
      const id = { deepId: spacecraft.id }
      if (selected) {
        const path = createFarPath(this.scene, this.lines, series.times, (time) => interpolateHelio(series, time), this.modelMatrix)
        path.show = this.lines.show
        this.selectedPath = { path, series }
      } else {
        this.lines.add({ positions: series.positions.map((km) => kmToCartesian(km)), width: 1, material: Material.fromType('Color', { color: colors.spacecraft.withAlpha(0.14) }) })
      }
      // The selected spacecraft uses the same on-screen satellite icon as Earth satellites (see selectedWorldPosition).
      if (selected) continue
      const marker = point(kmToCartesian(series.positions[0]), selected ? colors.selected : colors.spacecraft, selected ? 11 : 6, id)
      const name = label(spacecraft.name, marker.position, selected ? colors.selected : colors.spacecraft, id)
      // Spacecraft at a planet crowd its label; fade them out unless the camera is close.
      if (!selected && spacecraft.classification.startsWith('planet-orbiter:')) name.translucencyByDistance = new NearFarScalar(2e10, 1, 1e11, 0)
      this.moving.push({ series, point: marker, label: name })
    }
    this.scene.requestRender()
  }

  /** Earth's heliocentric position (km) at `time`, from the loaded planet samples. */
  earthAt(time: number) {
    return this.planetAt('earth', time)
  }

  /** Compute the inertial frame for `time`; null until Earth's ephemeris is loaded. */
  frameAt(time: number): CameraFrame | null {
    const earth = this.earthAt(time)
    return earth ? inertialFrame(time, earth, this.frame) : null
  }

  update(time: number, cameraDistance: number) {
    const frame = this.frameAt(time)
    if (!frame) return
    Matrix4.fromRotationTranslation(frame.rotation, frame.origin, this.modelMatrix)
    this.lines.modelMatrix = this.markers.modelMatrix = this.labels.modelMatrix = this.modelMatrix
    const inner = smoothstep(innerFade[0], innerFade[1], cameraDistance)
    const outer = smoothstep(outerFade[0], outerFade[1], cameraDistance)
    // Close up, each planet's dot hands over to its 3D globe.
    const positions = Object.fromEntries(this.planetMarkers.map(({ key }) => [key, this.planetAt(key, time)]))
    const radii = this.bodies.update(time, frame.rotation, frame.origin, positions)
    for (const { key, line, color } of this.orbitLines) {
      // The orbit is drawn as ~360 straight chords, which pass up to ~9,000 km (Mars) from the true path, so
      // close to a planet the line would miss its globe. Fade it out once the globe is clearly visible.
      const near = 1 - smoothstep(6, 15, radii[key] ?? 0)
      const alpha = (innerPlanets.has(key) ? inner : outer) * 0.45 * near
      line.show = alpha > 0.01
      line.material.uniforms.color = color.withAlpha(alpha)
    }
    for (const marker of this.moving) {
      const position = interpolateHelio(marker.series, time)
      marker.point.show = marker.label.show = Boolean(position)
      if (!position) continue
      marker.point.position = kmToCartesian(position, marker.point.position)
      marker.label.position = marker.point.position
    }
    this.selectedPath?.path.update(time)
    for (const { key, point, label, color } of this.planetMarkers) {
      const radius = radii[key] ?? 0
      // The dot gives way to the globe as it grows past a few pixels; the label once the globe fills the view.
      const dot = 1 - smoothstep(2, 5, radius)
      const name = 1 - smoothstep(30, 60, radius)
      point.show = point.show && dot > 0.01
      label.show = label.show && name > 0.01
      point.color = color.withAlpha(dot)
      point.outlineColor = colors.outline.withAlpha(dot)
      label.fillColor = color.withAlpha(name)
      label.outlineColor = colors.outline.withAlpha(name)
    }
  }

  /** A planet's heliocentric position (km) at `time`, from the loaded planet samples. */
  planetAt(key: string, time: number) {
    const planet = this.data.planets[key]
    return planet ? interpolateHelio(planet.series, time) : null
  }

  /** World (Earth-fixed, m) position of the selected spacecraft at `time`, after `update`. */
  selectedWorldPosition(time: number, result: Cartesian3) {
    const series = this.selectedPath?.series
    const position = series && interpolateHelio(series, time)
    return position ? Matrix4.multiplyByPoint(this.modelMatrix, kmToCartesian(position, result), result) : null
  }

  positionOf(id: number, time: number) {
    const series = this.data.trajectories.get(id)
    return series ? interpolateHelio(series, time) : null
  }

  destroy() {
    this.selectedPath?.path.destroy()
    this.bodies.destroy()
    if (this.scene.isDestroyed()) return
    for (const collection of [this.lines, this.markers, this.labels]) this.scene.primitives.remove(collection)
  }
}

export const presetRanges: Record<DeepPreset, number> = {
  inner: 4.2 * AU_KM * 1000,
  outer: 75 * AU_KM * 1000,
  heliosphere: 480 * AU_KM * 1000,
}

export function formatAu(km: number) {
  const au = km / AU_KM
  return au >= 10 ? `${au.toFixed(1)} AU` : `${au.toFixed(3)} AU`
}

export function formatLightTime(seconds: number) {
  if (seconds >= 86_400) return `${(seconds / 86_400).toFixed(2)} light-days`
  if (seconds >= 3_600) return `${(seconds / 3_600).toFixed(2)} light-hours`
  return `${(seconds / 60).toFixed(1)} light-minutes`
}

export function deepGroupLabel(classification: string) {
  if (classification === 'deep-space') return 'Deep space'
  const planet = classification.split(':')[1] ?? ''
  return `At ${planet.charAt(0).toUpperCase()}${planet.slice(1)}`
}
