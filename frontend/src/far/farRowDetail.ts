import { formatDistance } from '../lagrange'
import { formatAu } from '../deepSpace'
import { formatSignalDelay, signalSeconds } from '../SignalDelay'
import type { FarSelection } from './useFarView'

/** The distance line under a deep-space row: the same formatting as the details panel's "From Earth". */
export const deepRowDetail = (fromEarthKm: number) => `${formatAu(fromEarthKm)} · signal ${formatSignalDelay(signalSeconds(fromEarthKm))}`

/** The distance line under an L1/L2 row: distance from its Lagrange point, as in the details panel. */
export const lagrangeRowDetail = (fromPointKm: number, point: string) => `${formatDistance(fromPointKm)} from ${point}`

/**
 * The selected far spacecraft's row line, from the same live values the details panel shows, so the list
 * and the panel never disagree. Other rows use the list's values, which the backend computes for "now".
 */
export function selectedFarDetail(far: FarSelection): { id: number; detail: string } | null {
  if (far.deepSpacecraft && far.deepLiveValues) return { id: far.deepSpacecraft.id, detail: deepRowDetail(far.deepLiveValues.fromEarth) }
  if (far.farSpacecraft && far.farLive) {
    const point = far.farSpacecraft.classification
    const fromPoint = point === 'L1' ? far.farLive.distanceFromL1 : far.farLive.distanceFromL2
    if (fromPoint != null) return { id: far.farSpacecraft.id, detail: lagrangeRowDetail(fromPoint, point) }
  }
  return null
}
