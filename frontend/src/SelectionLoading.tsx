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
 * until its position, path and details have arrived. The parent keys the card by selection.
 */
export function SelectionLoading({ name, steps, reducedMotion, onVisible }: {
  name: string
  steps: LoadingStep[]
  reducedMotion: boolean
  onVisible: (visible: boolean) => void
}) {
  const finished = steps.every((step) => step.status === 'done' || step.status === 'failed')
  const [show, setShow] = useState(false)
  // Once a pick has fully loaded, later refreshes (time jumps, new orbit windows) don't bring the card back.
  const [completed, setCompleted] = useState(false)
  if (!completed && steps.every((step) => step.status === 'done')) setCompleted(true)
  const settled = finished || completed
  const [now, setNow] = useState(() => performance.now())
  const stepStart = useRef({ done: 0, at: performance.now() })

  useEffect(() => {
    if (settled) return
    const id = window.setTimeout(() => setShow(true), showDelayMs)
    return () => window.clearTimeout(id)
  }, [settled])

  const visible = !settled && show
  useEffect(() => {
    if (!visible) return
    onVisible(true)
    return () => onVisible(false)
  }, [visible, onVisible])
  useEffect(() => {
    if (!visible || reducedMotion) return
    const id = window.setInterval(() => setNow(performance.now()), 200)
    return () => window.clearInterval(id)
  }, [visible, reducedMotion])

  if (!visible) return null

  const done = steps.filter((step) => step.status === 'done' || step.status === 'failed').length
  if (stepStart.current.done !== done) {
    stepStart.current = { done, at: performance.now() }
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
      <div>
        <strong>Loading {name}</strong>
        {/* Phones show only this second row instead of the count and steps. */}
        <small className="loading-subtitle" aria-hidden="true">{done + 1}/{steps.length} · {current?.label}</small>
      </div>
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
    { label: 'Orbital path', status: orbitReady ? 'done' : orbitFailed || positionFailed ? 'failed' : positionReady ? 'loading' : 'waiting' },
    { label: 'Spacecraft details', status: detailsLoading ? 'loading' : 'done' },
  ]
}

/** Steps for an L1/L2 or deep-space spacecraft: its trajectory from JPL Horizons. */
export function farLoadingSteps(trajectoryReady: boolean, failed: boolean): LoadingStep[] {
  return [{ label: 'Trajectory from JPL Horizons', status: trajectoryReady ? 'done' : failed ? 'failed' : 'loading' }]
}
