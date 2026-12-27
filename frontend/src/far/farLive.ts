import { LIGHT_KM_S, interpolateHelio, interpolateVelocity, type HelioSeries, type LocalOrbit } from '../deepSpace'
import { distanceBetween, interpolateSeries, magnitude, type LagrangeClass, type RotatingSeries } from '../lagrange'

// Live values of the selected far spacecraft, kept apart from the (lazily loaded) detail panels.

export type DeepLive = {
  fromSun: number; fromEarth: number; lightSeconds: number; heliocentricSpeed: number | null; relativeSpeed: number | null
} | null

/** A craft this close to its planet moves too much in a day for the daily samples to place it. */
const NEAR_PLANET_KM = 200_000

type State = { position: number[]; velocity: number[] | null }
const add = (left: number[], right: number[]) => left.map((value, axis) => value + right[axis])

/** Where a craft is relative to its planet, and how fast it moves there, from the fine samples or its spot on the surface. */
function localState(local: LocalOrbit, time: number, toEcliptic: ToEcliptic): State | null {
  if (time < local.start || time > local.end) return null
  if (!local.site) {
    const position = interpolateHelio(local.series, time)
    return position && { position, velocity: interpolateVelocity(local.series, time) }
  }
  const position = toEcliptic(local.planet, time, local.site)
  const later = toEcliptic(local.planet, time + 60_000, local.site)
  return position && later && { position, velocity: position.map((value, axis) => (later[axis] - value) / 60) }
}

type ToEcliptic = (planet: string, time: number, km: number[]) => number[] | null

/**
 * The selected craft's Sun-centred position and velocity. Near a planet its daily samples are too coarse (an orbit
 * takes hours), so it is placed from the planet's own path plus the fine samples there. Until those are loaded, the
 * planet's position stands in for it and its speed is left out.
 */
function craftState(
  series: HelioSeries | undefined, time: number,
  near: { planet: string | null; planets: Record<string, { series: HelioSeries }>; local: LocalOrbit | null; toEcliptic: ToEcliptic } | undefined,
): State | null {
  const local = near?.local ? localState(near.local, time, near.toEcliptic) : null
  const planet = near?.planets[(local ? near.local?.planet : near.planet) ?? '']?.series
  const centre = planet && interpolateHelio(planet, time)
  const centreVelocity = planet && interpolateVelocity(planet, time)
  if (local && centre) {
    return { position: add(centre, local.position), velocity: local.velocity && centreVelocity ? add(centreVelocity, local.velocity) : null }
  }
  const position = series && interpolateHelio(series, time)
  if (!position) return null
  if (centre && Math.hypot(...position.map((value, axis) => value - centre[axis])) < NEAR_PLANET_KM) return { position: centre, velocity: null }
  return { position, velocity: interpolateVelocity(series, time) }
}

export function deepLive(
  series: HelioSeries | undefined, earth: HelioSeries | undefined, time: number, near?: Parameters<typeof craftState>[2],
): DeepLive {
  const state = craftState(series, time, near)
  const earthPosition = earth && interpolateHelio(earth, time)
  if (!state || !earthPosition) return null
  const { position, velocity } = state
  const fromEarth = Math.hypot(position[0] - earthPosition[0], position[1] - earthPosition[1], position[2] - earthPosition[2])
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

