import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from 'react'
import type ModelViewerType from './ModelViewer'

type Props = ComponentProps<typeof ModelViewerType>

const status = (message: string) => <div className="shape-model"><span className="shape-model-status" role="status">{message}</span></div>

const ModelViewer = lazy(() => import('./ModelViewer').catch(() => ({
  // Offline, or the site was redeployed since this page loaded. Uncaught, this would take the whole page down.
  default: (_: Props) => status('The 3D model couldn’t load. Reload the page to try again.'),
})))

/**
 * The 3D model viewer. The model, and three.js the first time, download only once its box is on screen:
 * the details panel is also built while the phone sheet is closed.
 */
export function LazyModelViewer(props: Props) {
  // A new model starts unseen.
  return <ModelWhenSeen key={props.url} {...props}/>
}

function ModelWhenSeen(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!box.current) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      setSeen(true)
    })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])
  if (!seen) return <div ref={box}>{status('Loading 3D model…')}</div>
  return <Suspense fallback={status('Loading 3D model…')}><ModelViewer {...props}/></Suspense>
}
