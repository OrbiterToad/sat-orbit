import type { StartupStep } from './StartupStatus'
import type { FarTarget } from './lagrange'
import type { LagrangeData } from './far/useLagrangeData'
import type { DeepSpaceData } from './far/useDeepSpaceData'
import type { LoadingStep } from './SelectionLoading'
import { siteById } from './far/surfaceSites'
import { dwarfSystem, planetName } from './far/planetBodies'

const presetNames = { inner: 'the inner solar system', outer: 'the outer solar system', heliosphere: 'the heliosphere' }

/** What the first-load card says it is loading: the Earth satellite, or the far view the page opened on. */
export function startupViewName(farTarget: FarTarget | null, satelliteName: string, lagrange: LagrangeData, deep: DeepSpaceData) {
  if (!farTarget) return satelliteName
  switch (farTarget.kind) {
    case 'point': return farTarget.point === 'both' ? 'Sun–Earth L1 and L2' : `Sun–Earth ${farTarget.point}`
    case 'spacecraft': return lagrange.lagrangeList?.spacecraft.find((item) => item.id === farTarget.id)?.name ?? 'the spacecraft'
    case 'deep': return deep.deepList?.spacecraft.find((item) => item.id === farTarget.id)?.name ?? 'the spacecraft'
    case 'preset': return presetNames[farTarget.preset]
    case 'planet': return planetName(farTarget.planet)
    case 'site': return siteById(farTarget.site)?.name ?? 'the landing site'
  }
}

/**
 * What the first-load card lists after the data server step. An Earth satellite needs its position and
 * orbital path; a far view (L1/L2, deep space, a planet or a landing site) needs its own Horizons data,
 * so a page reopened in a far view still shows progress while the backend wakes up.
 */
export function startupLoadingSteps({ farTarget, catalogue, name, position, orbit, lagrange, deep }: {
  farTarget: FarTarget | null
  catalogue: StartupStep
  name: string
  position: StartupStep
  orbit: StartupStep
  lagrange: LagrangeData
  deep: DeepSpaceData
}): LoadingStep[] {
  const catalogueStep: LoadingStep = { label: 'Satellite catalogue', status: catalogue }
  if (!farTarget) return [catalogueStep, { label: `Position of ${name}`, status: position }, { label: 'Orbital path', status: orbit }]

  if (farTarget.kind === 'point' || farTarget.kind === 'spacecraft') {
    const listStatus: StartupStep = lagrange.lagrangeList ? 'done' : lagrange.lagrangeListError ? 'failed' : 'loading'
    const pointsStatus: StartupStep = lagrange.lagrangePoints.L1 ? 'done' : lagrange.lagrangeDataError ? 'failed' : lagrange.lagrangeList ? 'loading' : 'waiting'
    const steps: LoadingStep[] = [catalogueStep, { label: 'L1 and L2 spacecraft', status: listStatus }, { label: 'Lagrange points', status: pointsStatus }]
    if (farTarget.kind === 'spacecraft') {
      const craft = lagrange.lagrangeList?.spacecraft.find((item) => item.id === farTarget.id)
      const trajectoryReady = lagrange.lagrangeTrajectories.get(farTarget.id)?.window === String(lagrange.lagrangeBlock)
      steps.push({
        label: `Trajectory of ${craft?.name ?? 'the spacecraft'}`,
        status: trajectoryReady ? 'done' : lagrange.lagrangeDataError || lagrange.lagrangeListError ? 'failed' : lagrange.lagrangeList ? 'loading' : 'waiting',
      })
    }
    return steps
  }

  const needed = farTarget.kind === 'planet' && dwarfSystem(farTarget.planet) ? farTarget.planet : 'earth'
  const planetsStatus: StartupStep = deep.deepPlanets[needed] ? 'done' : deep.deepDataError ? 'failed' : 'loading'
  const steps: LoadingStep[] = [catalogueStep, { label: 'Planet positions', status: planetsStatus }]
  if (farTarget.kind === 'deep') {
    const craft = deep.deepList?.spacecraft.find((item) => item.id === farTarget.id)
    const trajectoryReady = deep.deepTrajectories.get(farTarget.id)?.window === String(deep.deepBlock)
    steps.push({
      label: `Trajectory of ${craft?.name ?? 'the spacecraft'}`,
      status: trajectoryReady ? 'done' : deep.deepDataError || deep.deepListError ? 'failed' : deep.deepList ? 'loading' : 'waiting',
    })
  }
  return steps
}
