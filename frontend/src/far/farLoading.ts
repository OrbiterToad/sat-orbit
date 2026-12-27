import { isLagrangeTarget, type FarTarget } from '../lagrange'
import type { DeepSpaceData } from './useDeepSpaceData'
import type { LagrangeData } from './useLagrangeData'
import { bodyInSentence, PLANET_BODIES } from './planetBodies'
import { siteById } from './surfaceSites'

/**
 * True when what a far view shows couldn't be loaded, so the map has nothing for it and stays where it was.
 * Requests are retried by themselves (useRetry), and count as loading again while they run.
 */
export function farFailed(farTarget: FarTarget | null, lagrange: LagrangeData, deep: DeepSpaceData): boolean {
  if (!farTarget) return false
  if (isLagrangeTarget(farTarget)) {
    return lagrange.lagrangeList ? Boolean(lagrange.lagrangeDataError) && lagrange.pointsLoading : Boolean(lagrange.lagrangeListError)
  }
  if (farTarget.kind === 'deep') return !deep.deepList && Boolean(deep.deepListError)
  if (!deep.deepDataError) return false
  if (farTarget.kind === 'preset') return deep.planetsLoading
  const body = farTarget.kind === 'planet' ? farTarget.planet : siteById(farTarget.site)?.body
  return Boolean(body) && !deep.deepPlanets[body!]
}

/** What a far view is still waiting for, or null. A failed request isn't loading: see farFailed. */
export function farLoading(farTarget: FarTarget | null, scenesLoading: boolean, lagrange: LagrangeData, deep: DeepSpaceData): string | null {
  if (scenesLoading) return '3D scene'
  if (isLagrangeTarget(farTarget)) {
    if (lagrange.lagrangeListError || lagrange.lagrangeDataError) return null
    if (!lagrange.lagrangeList) return 'L1 and L2 spacecraft'
    if (lagrange.pointsLoading) return 'Lagrange points'
    return farTarget.kind === 'spacecraft' && lagrange.lagrangeTrajectories.get(farTarget.id)?.window !== String(lagrange.lagrangeBlock)
      ? 'Trajectory from JPL Horizons' : null
  }
  if (deep.deepDataError) return null
  if (deep.planetsLoading) return 'Planet positions'
  if (farTarget?.kind === 'deep') {
    if (deep.deepListError) return null
    if (!deep.deepList) return 'Deep-space spacecraft'
    if (deep.deepTrajectories.get(farTarget.id)?.window !== String(deep.deepBlock)) return 'Trajectory from JPL Horizons'
    return deep.deepLocalPending && deep.orbiterPlanet ? `Orbit around ${bodyInSentence(deep.orbiterPlanet)}` : null
  }
  const body = farTarget?.kind === 'planet' ? farTarget.planet : farTarget?.kind === 'site' ? siteById(farTarget.site)?.body : undefined
  if (!body || deep.deepPlanets[body]) return null
  // Moons with their own fine samples come separately from the planets; so do the dwarf planets.
  if (PLANET_BODIES[body]?.parent) return deep.moonsLoading ? 'Moon positions' : null
  return PLANET_BODIES[body]?.dwarf ? 'Dwarf planet positions' : null
}
