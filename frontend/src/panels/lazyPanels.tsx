import { useEffect, useState, type ComponentType } from 'react'
import { useRetry } from '../far/useRetry'
import { StatusMessage } from '../SpacecraftInfo'

/**
 * Far-space and planet panels, loaded the first time they are shown so the first visit only downloads
 * what the Earth view needs. Each wrapper takes the same props as the panel it stands for.
 */
function lazyPanel<P extends object>(load: () => Promise<ComponentType<P>>) {
  // Kept once loaded, so opening the panel again shows it at once.
  let Panel: ComponentType<P> | null = null
  return function LazyPanel(props: P) {
    const { attempt, retryLater } = useRetry()
    const [state, setState] = useState<'loading' | 'ready' | 'failed'>(Panel ? 'ready' : 'loading')
    useEffect(() => {
      if (Panel) return
      let cancelled = false
      load().then((component) => {
        Panel = component
        if (!cancelled) setState('ready')
      }, (error: unknown) => {
        // Offline, or the site was redeployed since this page loaded, which only a reload fixes.
        if (cancelled) return
        setState('failed')
        retryLater(error)
      })
      return () => { cancelled = true }
    }, [attempt, retryLater])
    if (Panel && state === 'ready') return <Panel {...props}/>
    return state === 'failed'
      ? <StatusMessage message="This panel couldn't load. It tries again by itself. If it stays like this, reload the page." error/>
      : <StatusMessage message="Loading…"/>
  }
}

export const BodyDetails = lazyPanel(() => import('./BodyDetails').then((module) => module.BodyDetails))
export const DeepSpaceDetails = lazyPanel(() => import('../DeepSpaceDetails').then((module) => module.DeepSpaceDetails))
export const LagrangeDetails = lazyPanel(() => import('../LagrangeDetails').then((module) => module.LagrangeDetails))
export const SurfaceSiteDetails = lazyPanel(() => import('./SurfaceSites').then((module) => module.SurfaceSiteDetails))
