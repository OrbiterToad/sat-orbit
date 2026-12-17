import { Cartesian3, JulianDate, Math as CesiumMath, Matrix3, Transforms } from 'cesium'
import type { CameraFrame } from './lagrange'

export const AU_KM = 149_597_870.7
export { LIGHT_KM_S } from './SignalDelay'

export type DeepSpacecraft = {
  id: number
  name: string
  cospar_id: string | null
  aliases: string
  classification: string
  distance_from_earth_km?: number
  /** Set for rovers and landers, which sit on their planet's surface rather than orbit it. */
  surface?: SurfaceKind | null
}
export type SurfaceKind = 'rover' | 'lander'
export type DeepList = {
  status: 'ready' | 'discovering' | 'refreshing'
  discovered_at: string | null
  progress: { checked: number; total: number } | null
  spacecraft: DeepSpacecraft[]
}
type SeriesResponse = { times: string[]; positions_km: number[][]; velocities_km_s: number[][] }
export type DeepTrajectoryResponse = SeriesResponse & { id: number; fetched_at: string; cache_stale: boolean }
type OrbitTrajectoryResponse = SeriesResponse & {
  id: number; planet: string; start: string; end: string; step_seconds: number; period_seconds: number | null
  fetched_at: string; cache_stale: boolean
}
/** A rover or lander's fixed spot on its planet, in body-fixed km (x towards the prime meridian, z north). */
type SurfaceResponse = { id: number; planet: string; surface: SurfaceKind; start: string; end: string; body_fixed_km: number[] }
export type LocalTrajectoryResponse = OrbitTrajectoryResponse | SurfaceResponse
/**
 * A planet orbiter's path relative to its planet's centre (ecliptic J2000, km), finely sampled;
 * or, for a rover or lander, its body-fixed site, which turns with the planet.
 */
export type LocalOrbit = {
  id: number; planet: string; series: HelioSeries; periodSeconds: number | null; start: number; end: number; site: number[] | null
  /** Set for a flyby: the closest distance to the planet's centre (km). */
  closestKm?: number
}

/** A cruise spacecraft's close pass by a planet, planet-centred and finely sampled around closest approach. */
type FlybyResponse = SeriesResponse & { planet: string; start: string; end: string; closest_time: string; closest_km: number; step_seconds: number }
export type FlybysResponse = { id: number; start: string; end: string; flybys: FlybyResponse[] }
export const toFlybys = (data: FlybysResponse): LocalOrbit[] => data.flybys.map((flyby) => ({
  id: data.id, planet: flyby.planet, series: toHelioSeries(flyby), periodSeconds: null,
  start: Date.parse(flyby.start), end: Date.parse(flyby.end), site: null, closestKm: flyby.closest_km,
}))

export const toLocalOrbit = (data: LocalTrajectoryResponse): LocalOrbit => 'body_fixed_km' in data
  ? {
    id: data.id, planet: data.planet, series: { times: [], positions: [], velocities: [] }, periodSeconds: null,
    start: Date.parse(data.start), end: Date.parse(data.end), site: data.body_fixed_km,
  }
  : {
    id: data.id, planet: data.planet, series: toHelioSeries(data), periodSeconds: data.period_seconds,
    start: Date.parse(data.start), end: Date.parse(data.end), site: null,
  }

/** Planets share one sampling grid, given once as `times`; a planet carries its own only if it differs. */
export type PlanetsResponse = {
  fetched_at: string; times?: string[]
  planets: Record<string, Omit<SeriesResponse, 'times'> & { name: string; times?: string[] }>
}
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

export const presetRanges: Record<DeepPreset, number> = {
  inner: 4.2 * AU_KM * 1000,
  outer: 75 * AU_KM * 1000,
  heliosphere: 480 * AU_KM * 1000,
}

export function formatAu(km: number) {
  const au = km / AU_KM
  return au >= 10 ? `${au.toFixed(1)} AU` : `${au.toFixed(3)} AU`
}

export function deepGroupLabel(classification: string, surface?: SurfaceKind | null) {
  if (classification === 'deep-space') return 'Deep space'
  const planet = classification.split(':')[1] ?? ''
  const name = planet === 'moon' ? 'the Moon' : `${planet.charAt(0).toUpperCase()}${planet.slice(1)}`
  return surface ? `${surface === 'rover' ? 'Rover' : 'Lander'} on ${name}` : `At ${name}`
}
