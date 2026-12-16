import { LIGHT_KM_S, interpolateHelio, interpolateVelocity, type HelioSeries } from '../deepSpace'
import { distanceBetween, interpolateSeries, magnitude, type LagrangeClass, type RotatingSeries } from '../lagrange'

// Live values of the selected far spacecraft, kept apart from the (lazily loaded) detail panels.

export type DeepLive = {
  fromSun: number; fromEarth: number; lightSeconds: number; heliocentricSpeed: number | null; relativeSpeed: number | null
} | null

export function deepLive(series: HelioSeries | undefined, earth: HelioSeries | undefined, time: number): DeepLive {
  const position = series && interpolateHelio(series, time)
  const earthPosition = earth && interpolateHelio(earth, time)
  if (!position || !earthPosition) return null
  const fromEarth = Math.hypot(position[0] - earthPosition[0], position[1] - earthPosition[1], position[2] - earthPosition[2])
  const velocity = series && interpolateVelocity(series, time)
  const earthVelocity = earth && interpolateVelocity(earth, time)
  return {
    fromSun: Math.hypot(position[0], position[1], position[2]),
    fromEarth,
    lightSeconds: fromEarth / LIGHT_KM_S,
    heliocentricSpeed: velocity ? Math.hypot(velocity[0], velocity[1], velocity[2]) : null,
    relativeSpeed: velocity && earthVelocity
      ? Math.hypot(velocity[0] - earthVelocity[0], velocity[1] - earthVelocity[1], velocity[2] - earthVelocity[2]) : null,
  }
}

export type LagrangeLive = { distanceFromEarth: number; distanceFromL1: number | null; distanceFromL2: number | null; speed: number | null } | null

export function lagrangeLive(
  series: RotatingSeries | undefined, speeds: RotatingSeries | undefined,
  points: Partial<Record<LagrangeClass, RotatingSeries>>, time: number,
): LagrangeLive {
  const position = series && interpolateSeries(series, time)
  if (!position) return null
  const l1 = points.L1 && interpolateSeries(points.L1, time)
  const l2 = points.L2 && interpolateSeries(points.L2, time)
  const speed = speeds && interpolateSeries(speeds, time)
  return {
    distanceFromEarth: magnitude(position),
    distanceFromL1: l1 ? distanceBetween(position, l1) : null,
    distanceFromL2: l2 ? distanceBetween(position, l2) : null,
    speed: speed ? speed[0] : null,
  }
}

