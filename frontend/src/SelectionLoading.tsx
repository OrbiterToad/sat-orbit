import { useEffect, useRef, useState } from 'react'
import { Check, Circle, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { StartupStep } from './StartupStatus'

export type LoadingStep = { label: string; status: StartupStep }

// Wait briefly before showing, so cached or fast responses don't flash the card.
const showDelayMs = 250
// How long a step usually takes; the bar creeps towards the next step over about this time.
const typicalStepMs = 1500

function StepIcon({ status }: { status: StartupStep }) {
  if (status === 'done') return <Check size={13} aria-hidden="true"/>
  if (status === 'failed') return <TriangleAlert size={13} aria-hidden="true"/>
  if (status === 'loading') return <LoaderCircle size={13} className="startup-spinner" aria-hidden="true"/>
  return <Circle size={9} aria-hidden="true"/>
}

/**
 * A small card over the globe with a progress bar, shown after picking a satellite or spacecraft
 * until its position, path and details have arrived. `selectionKey` restarts it for each new pick.
 */
export function SelectionLoading({ selectionKey, name, steps, reducedMotion }: {
  selectionKey: string
  name: string
  steps: LoadingStep[]
  reducedMotion: boolean
}) {
  const finished = steps.every((step) => step.status === 'done' || step.status === 'failed')
  const [visibleKey, setVisibleKey] = useState<string | null>(null)
  // Once a pick has fully loaded, later refreshes (time jumps, new orbit windows) don't bring the card back.
  const [completedKey, setCompletedKey] = useState<string | null>(null)
  if (finished && completedKey !== selectionKey) setCompletedKey(selectionKey)
  const settled = finished || completedKey === selectionKey
  const [now, setNow] = useState(() => performance.now())
  const stepStart = useRef({ key: selectionKey, done: 0, at: performance.now() })

  useEffect(() => {
    if (settled) return
    const id = window.setTimeout(() => setVisibleKey(selectionKey), showDelayMs)
    return () => window.clearTimeout(id)
  }, [selectionKey, settled])

  const visible = !settled && visibleKey === selectionKey
  useEffect(() => {
    if (!visible || reducedMotion) return
    const id = window.setInterval(() => setNow(performance.now()), 200)
    return () => window.clearInterval(id)
  }, [visible, reducedMotion])

  if (!visible) return null

  const done = steps.filter((step) => step.status === 'done' || step.status === 'failed').length
  if (stepStart.current.key !== selectionKey || stepStart.current.done !== done) {
    stepStart.current = { key: selectionKey, done, at: performance.now() }
  }
  // Each finished step fills its share of the bar. The current one eases towards 80% of its share,
  // so the bar keeps moving while a slow request is pending without claiming it is finished.
  const waited = reducedMotion ? 0 : Math.max(0, now - stepStart.current.at)
  const partial = 0.8 * (1 - Math.exp(-waited / typicalStepMs))
  const progress = Math.round(Math.min(0.97, (done + partial) / steps.length) * 100)
  const current = steps.find((step) => step.status === 'loading') ?? steps.find((step) => step.status === 'waiting')

  return <section className="selection-loading" aria-label={`Loading ${name}`}>
    <div className="selection-loading-head">
      <LoaderCircle size={15} className="startup-spinner" aria-hidden="true"/>
      <strong>Loading {name}</strong>
      <span className="selection-loading-count">{done}/{steps.length}</span>
    </div>
    <div className="startup-progress" role="progressbar" aria-label={`Loading ${name}`}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
      <span style={{ width: `${progress}%` }}/>
    </div>
    <p className="sr-only" role="status" aria-live="polite">{current ? `${current.label}…` : ''}</p>
    <ol>
      {steps.map((step) => <li key={step.label} className={`startup-step startup-step-${step.status}`}>
        <StepIcon status={step.status}/>
        <span>{step.label}</span>
      </li>)}
    </ol>
  </section>
}

/** Steps for an Earth satellite: its position, then its orbital path, alongside its ESA details. */
export function satelliteLoadingSteps({ positionReady, positionFailed, orbitReady, orbitFailed, detailsLoading }: {
  positionReady: boolean
  positionFailed: boolean
  orbitReady: boolean
  orbitFailed: boolean
  detailsLoading: boolean
}): LoadingStep[] {
  return [
    { label: 'Position', status: positionReady ? 'done' : positionFailed ? 'failed' : 'loading' },
    { label: 'Orbital path', status: orbitReady ? 'done' : orbitFailed ? 'failed' : positionReady ? 'loading' : 'waiting' },
    { label: 'Spacecraft details', status: detailsLoading ? 'loading' : 'done' },
  ]
}

/** Steps for an L1/L2 or deep-space spacecraft: its trajectory from JPL Horizons. */
export function farLoadingSteps(trajectoryReady: boolean, failed: boolean): LoadingStep[] {
  return [{ label: 'Trajectory from JPL Horizons', status: trajectoryReady ? 'done' : failed ? 'failed' : 'loading' }]
}
