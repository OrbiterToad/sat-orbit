import { useEffect, useState } from 'react'
import { Check, Circle, LoaderCircle, OctagonAlert, RotateCcw, TriangleAlert, X } from 'lucide-react'
import type { ServerState } from './startup'
import type { LoadingStep } from './SelectionLoading'

export type StartupStep = 'waiting' | 'loading' | 'done' | 'failed'

const expectedWakeSeconds = 60

function StepIcon({ status }: { status: StartupStep }) {
  if (status === 'done') return <Check size={14} aria-hidden="true"/>
  if (status === 'failed') return <TriangleAlert size={14} aria-hidden="true"/>
  if (status === 'loading') return <LoaderCircle size={14} className="startup-spinner" aria-hidden="true"/>
  return <Circle size={10} aria-hidden="true"/>
}

const stepState: Record<StartupStep, string> = { waiting: 'Waiting', loading: 'Loading', done: 'Done', failed: 'Failed' }

/** First-load progress shown over the globe while the API wakes up and the first view's data loads. */
export function StartupStatus({ server, startedAt, name, dataSteps, onRetry, onDismiss }: {
  server: ServerState
  startedAt: number
  name: string
  /** What loads once the server answers: see startupLoadingSteps. */
  dataSteps: LoadingStep[]
  onRetry: () => void
  onDismiss: () => void
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const serverReady = server === 'ready'
  const elapsed = Math.max(0, Math.round((now - startedAt) / 1000))
  // Requests made while the server sleeps fail; they wait until it answers and run again.
  const pending = (status: StartupStep): StartupStep => serverReady ? status : server === 'unreachable' ? 'failed' : 'waiting'
  const steps = [
    {
      label: serverReady ? 'Data server connected' : server === 'unreachable' ? 'Data server not responding' : server === 'waking' ? `Waking up the data server · ${elapsed} s` : 'Connecting to the data server',
      status: (serverReady ? 'done' : server === 'unreachable' ? 'failed' : 'loading') as StartupStep,
    },
    ...dataSteps.map((step) => ({ label: step.label, status: pending(step.status) })),
  ]
  const failed = steps.some((step) => step.status === 'failed')
  const serverProgress = serverReady ? 1 : server === 'unreachable' ? 0 : Math.min(0.9, elapsed / expectedWakeSeconds)
  const progress = Math.round(((serverProgress + steps.slice(1).filter((step) => step.status === 'done').length) / steps.length) * 100)
  const heading = server === 'unreachable' ? 'No server response'
    : failed ? 'Some data missing'
      : server === 'waking' ? 'Waking up the server…'
        : `Loading ${name}…`

  const current = steps.find((step) => step.status === 'loading') ?? steps.find((step) => step.status === 'waiting')

  // Part of the data failing is a warning; no server at all is an error.
  const tone = server === 'unreachable' ? 'error' : failed ? 'warning' : 'normal'

  return <section className={`startup-status startup-${tone}`} aria-labelledby="startup-status-heading">
    <header>
      {tone === 'warning' && <TriangleAlert size={16} className="startup-tone-icon" aria-hidden="true"/>}
      {tone === 'error' && <OctagonAlert size={16} className="startup-tone-icon" aria-hidden="true"/>}
      <div>
        <h2 id="startup-status-heading">{heading}</h2>
        {/* Phones show only this second row instead of the text, steps and button below. */}
        {failed ? <button type="button" className="loading-subtitle" onClick={onRetry}>Tap to try again</button>
          : <small className="loading-subtitle" aria-hidden="true">
            {server === 'waking' ? `${elapsed} s · can take a minute` : `${steps.filter((step) => step.status === 'done').length + 1}/${steps.length} · ${current?.label}`}
          </small>}
      </div>
      <button type="button" className="startup-dismiss" aria-label="Hide loading progress" title="Hide" onClick={onDismiss}><X size={15}/></button>
    </header>
    <p role="status" aria-live="polite">
      {server === 'unreachable' ? 'Check your connection and try again. The globe still works on its own.'
        : failed ? 'Try again, or keep exploring the globe.'
          : server === 'waking' ? 'After a quiet spell this can take up to a minute. You can explore the globe meanwhile.'
            : 'The globe is ready. Satellite data appears as each part arrives.'}
    </p>
    <div className="startup-progress" role="progressbar" aria-label="Loading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
      <span style={{ width: `${progress}%` }}/>
    </div>
    <ol>
      {steps.map((step) => <li key={step.label} className={`startup-step startup-step-${step.status}`}>
        <StepIcon status={step.status}/>
        <span>{step.label}</span>
        <span className="sr-only">{stepState[step.status]}</span>
      </li>)}
    </ol>
    {(failed) && <button type="button" className="filter startup-retry" onClick={onRetry}><RotateCcw size={14}/> Try again</button>}
  </section>
}
