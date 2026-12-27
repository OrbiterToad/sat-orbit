import { formatDistance } from '../lagrange'
import { AU_KM, formatAu } from '../deepSpace'
import { formatNumber, formatPeriod } from '../format'
import { formatSignalDelay, signalSeconds } from '../SignalDelay'
import type { FarSelection } from './useFarView'

/** A far distance: AU from 0.05 AU out, km closer in (the Moon, L1/L2), as in the details header. */
export const farDistance = (km: number) => km >= 0.05 * AU_KM ? formatAu(km) : formatDistance(km)

/** "signal 4.9 s", with spaces that never break, so no unit ends up alone on a line. */
const rowSignal = (km: number) => `signal ${formatSignalDelay(signalSeconds(km))}`.replace(/ /g, '\u00a0')

/** The distance line under a deep-space row: the same formatting as the details panel's "From Earth". */
export const deepRowDetail = (fromEarthKm: number) => `${farDistance(fromEarthKm)} · ${rowSignal(fromEarthKm)}`

/** The distance line under an L1/L2 row: distance from Earth and signal delay, like deep-space rows, in the panel's units. */
export const lagrangeRowDetail = (fromEarthKm: number) => `${formatDistance(fromEarthKm)} · ${rowSignal(fromEarthKm)}`

const orbitClassNames: Record<string, string> = {
  LEO: 'Low Earth orbit', MEO: 'Medium Earth orbit', GEO: 'Geosynchronous orbit', HEO: 'Highly elliptical orbit',
}
/** Old geostationary satellites drift to about 15° of tilt; the ones launched tilted, tracing a figure of eight, start near 28°. */
const GEOSTATIONARY_MAX_TILT = 20

/** Where an Earth satellite is, in words, for the catalogue row's second line. */
export const orbitClassName = (category: string, inclinationDeg?: number) =>
  category === 'GEO' && inclinationDeg != null && inclinationDeg < GEOSTATIONARY_MAX_TILT ? 'Geostationary orbit' : orbitClassNames[category] ?? category

/** An Earth satellite row's third line: altitude (or its range on an elliptical orbit) and period, e.g. "414 km · 92.9 min". */
export function earthRowDetail(satellite: { period_minutes?: number; perigee_km?: number; apogee_km?: number }) {
  const { period_minutes: period, perigee_km: perigee, apogee_km: apogee } = satellite
  if (period == null || perigee == null || apogee == null) return ''
  const altitude = apogee - perigee > 1000
    ? `${formatNumber(perigee)}–${formatNumber(apogee)} km`
    : `${formatNumber((perigee + apogee) / 2)} km`
  return `${altitude} · ${formatPeriod(period)}`
}

/**
 * The selected far spacecraft's row line, from the same live values the details panel shows, so the list
 * and the panel never disagree. Other rows use the list's values, which the backend computes for "now".
 */
export function selectedFarDetail(far: FarSelection): { id: number; detail: string } | null {
  if (far.deepSpacecraft && far.deepLiveValues) return { id: far.deepSpacecraft.id, detail: deepRowDetail(far.deepLiveValues.fromEarth) }
  if (far.farSpacecraft && far.farLive) {
    return { id: far.farSpacecraft.id, detail: lagrangeRowDetail(far.farLive.distanceFromEarth) }
  }
  return null
}
