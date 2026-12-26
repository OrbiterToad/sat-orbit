import { lazy, Suspense, type ComponentProps } from 'react'
import type ModelViewerType from './ModelViewer'

type Props = ComponentProps<typeof ModelViewerType>

const status = (message: string) => <div className="shape-model"><span className="shape-model-status" role="status">{message}</span></div>

const ModelViewer = lazy(() => import('./ModelViewer').catch(() => ({
  // Offline, or the site was redeployed since this page loaded. Uncaught, this would take the whole page down.
  default: (_: Props) => status('The 3D model couldn’t load. Reload the page to try again.'),
})))

/** The 3D model viewer, downloaded (with three.js) the first time a model is shown. */
export function LazyModelViewer(props: Props) {
  return <Suspense fallback={status('Loading 3D model…')}><ModelViewer {...props}/></Suspense>
}
