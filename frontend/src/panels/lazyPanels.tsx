import { lazy, Suspense, type ComponentType } from 'react'
import { StatusMessage } from '../SpacecraftInfo'

/**
 * Far-space and planet panels, loaded the first time they are shown so the first visit only downloads
 * what the Earth view needs. Each wrapper takes the same props as the panel it stands for.
 */
function lazyPanel<P extends object>(load: () => Promise<ComponentType<P>>) {
  const Panel = lazy(() => load().then<{ default: ComponentType<P> }, { default: ComponentType<P> }>(
    (component) => ({ default: component }),
    // Offline, or the site was redeployed since this page loaded.
    () => ({ default: () => <StatusMessage message="This panel couldn't load. Reload the page to try again." error/> }),
  )) as unknown as ComponentType<P>
  return function LazyPanel(props: P) {
    return <Suspense fallback={<StatusMessage message="Loading…"/>}><Panel {...props}/></Suspense>
  }
}

export const PlanetsTab = lazyPanel(() => import('./PlanetsTab').then((module) => module.PlanetsTab))
export const BodyDetails = lazyPanel(() => import('./PlanetsTab').then((module) => module.BodyDetails))
export const DeepSpaceDetails = lazyPanel(() => import('../DeepSpaceDetails').then((module) => module.DeepSpaceDetails))
export const LagrangeDetails = lazyPanel(() => import('../LagrangeDetails').then((module) => module.LagrangeDetails))
export const SurfaceSiteDetails = lazyPanel(() => import('./SurfaceSites').then((module) => module.SurfaceSiteDetails))
