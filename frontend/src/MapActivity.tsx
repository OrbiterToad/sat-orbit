import { useEffect, useState } from 'react'
import { LoaderCircle, TriangleAlert } from 'lucide-react'
import type { ServerState } from './startup'
import type { LoadingStep } from './SelectionLoading'

export type Activity = { title: string; detail: string; /** 0–100, or left out when there is no telling how far along it is. */ progress?: number; /** The pick couldn't load. */ failed?: boolean }

// Map tiles load in short bursts, so the bar waits a moment before it shows and again before it goes.
const showDelayMs = 400
const hideDelayMs = 400

/**
 * What the map is busy with, most important first, for the times when neither the first-load card
 * nor the card for a new pick is showing.
 */
export function mapActivity({ globeStarting, startup, failed, far, orbitLoading, imageryLoading, name }: {
  globeStarting: boolean
  /** The first load, until it finishes or its card is closed. */
  startup: { server: ServerState; name: string; steps: LoadingStep[] } | null
  /** The selected object couldn't load, so the map has nothing to show for it. */
  failed: { name: string; detail: string; /** Said instead of "Couldn't load …". */ title?: string } | null
  /** What a far view (L1/L2, deep space, planets) is waiting for. */
  far: { name: string; detail: string } | null
  orbitLoading: boolean
  imageryLoading: boolean
  name: string
}): Activity | null {
  if (globeStarting) return { title: 'Starting the globe…', detail: 'Setting up the 3D view' }
  if (startup) {
    // Counts the server connection as the first step, as the first-load card does.
    const connected = startup.server === 'ready'
    const done = connected ? 1 + startup.steps.filter((step) => step.status === 'done').length : 0
    const total = startup.steps.length + 1
    const current = connected ? startup.steps.find((step) => step.status !== 'done')?.label : 'Connecting to the data server'
    if (current) return { title: `Loading ${startup.name}…`, detail: `${done + 1}/${total} · ${current}`, progress: Math.round(done / total * 100) }
  }
  if (failed) return { title: failed.title ?? `Couldn't load ${failed.name}`, detail: failed.detail, failed: true }
  if (far) return { title: `Loading ${far.name}…`, detail: far.detail }
  if (orbitLoading) return { title: 'Calculating orbital path…', detail: name }
  if (imageryLoading) return { title: 'Loading map imagery…', detail: 'Fetching map tiles' }
  return null
}

/** The loading bar for everything on the map that has no card of its own. It stays away while one of those cards shows (`covered`). */
export function MapActivity({ activity, covered }: { activity: Activity | null; covered: boolean }) {
  const [shown, setShown] = useState<Activity | null>(null)
  const { title, detail, progress, failed } = activity ?? {}
  const visible = shown !== null
  useEffect(() => {
    // Without this it would linger for a moment after the card is gone, for work that is already done.
    if (covered) return setShown(null)
    const next = title === undefined || detail === undefined ? null : { title, detail, progress, failed }
    // Once the bar is up, a change of message shows at once.
    if (next && visible) return setShown(next)
    const id = window.setTimeout(() => setShown(next), next ? showDelayMs : hideDelayMs)
    return () => window.clearTimeout(id)
  }, [title, detail, progress, failed, visible, covered])

  if (!shown || covered) return null
  return <section className={`selection-loading map-activity ${shown.failed ? 'startup-error' : ''}`} aria-label={shown.title}>
    <div className="selection-loading-head">
      {shown.failed ? <TriangleAlert size={15} className="startup-tone-icon" aria-hidden="true"/>
        : <LoaderCircle size={15} className="startup-spinner" aria-hidden="true"/>}
      <div>
        <strong>{shown.title}</strong>
        <small className="loading-subtitle">{shown.detail}</small>
      </div>
    </div>
    {shown.failed ? <div className="startup-progress"/> : <div className={`startup-progress ${shown.progress === undefined ? 'startup-progress-unknown' : ''}`} role="progressbar" aria-label={shown.title}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown.progress}>
      <span style={shown.progress === undefined ? undefined : { width: `${shown.progress}%` }}/>
    </div>}
    <p className="sr-only" role="status" aria-live="polite">{shown.title}{shown.failed ? `. ${shown.detail}` : ''}</p>
  </section>
}
