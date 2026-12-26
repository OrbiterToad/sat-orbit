import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, Compass, X } from 'lucide-react'
import { phoneQuery } from './mobile/phoneLayout'
import './walkthrough.css'

const storageKey = 'sat-orbit.walkthrough'
export type WalkthroughOutcome = 'completed' | 'skipped'

/** True once the visitor has finished or skipped the walkthrough on this browser. */
export function walkthroughSeen() {
  try {
    const value = localStorage.getItem(storageKey)
    return value === 'completed' || value === 'skipped'
  } catch {
    // Without storage, show the guide once per page load rather than never.
    return false
  }
}

function rememberWalkthrough(outcome: WalkthroughOutcome) {
  try {
    localStorage.setItem(storageKey, outcome)
  } catch {
    // The guide still closes for this visit.
  }
}

type Step = {
  title: string
  /** Text for wide screens and, when it differs, for phones. */
  body: string
  phoneBody?: string
  /** Candidate targets in order of preference. The first visible one is highlighted. */
  targets: string[]
  phoneTargets?: string[]
  /** Only shown while time simulation is on, since the step points at the time bar. */
  timeSimulation?: boolean
}

const allSteps: Step[] = [
  {
    title: 'Welcome to sat-orbit',
    body: 'Follow satellites around the Earth and see where they are right now. This short tour shows you how to find a satellite and move around the globe. It takes about a minute.',
    targets: [],
  },
  {
    title: 'Find a satellite',
    body: 'Search the catalogue by name or ID, or narrow it by orbit and mission. Select a row to show it on the globe. You can also press / at any time to jump straight to a satellite.',
    phoneBody: 'Tap Catalogue to search by name or ID, or narrow the list by orbit and mission. Select a row to show it on the globe.',
    targets: ['#satellite-catalogue .search', '.switcher-trigger'],
    phoneTargets: ['.mobile-panels [aria-controls="satellite-catalogue"]', '.switcher-trigger'],
  },
  {
    title: 'Explore the globe',
    body: 'Drag to turn the Earth and scroll to zoom. The highlighted marker is the selected satellite. The dashed line shows where it has been and the solid line shows where it is heading.',
    phoneBody: 'Drag to turn the Earth and pinch to zoom. The highlighted marker is the selected satellite. The dashed line shows where it has been and the solid line shows where it is heading.',
    targets: ['#orbit-map', '#globe-status'],
  },
  {
    title: 'Keep the satellite in view',
    body: 'Follow keeps the camera on the satellite, Fit orbit frames its whole path, and Find selected brings it back when it drifts off-screen or behind the Earth. Switch between 3D and a flat 2D map here too.',
    targets: ['.map-toolbar'],
  },
  {
    title: 'Control time',
    timeSimulation: true,
    body: 'Play or pause the simulation, step back or forward, or pick a speed of up to 1 hour per second. Drag along the timeline to move around the current time: 30 minutes either side at normal speed, wider when you speed up.',
    targets: ['#simulation-controls .time-info', '#simulation-controls'],
    phoneTargets: ['#simulation-controls'],
  },
  {
    title: 'Jump to any moment',
    timeSimulation: true,
    body: 'Choose an exact date and time to see where a satellite will be. When you are done exploring, Return to now brings the clock back to the present.',
    targets: ['#simulation-controls .timeline-actions', '#simulation-controls'],
  },
]

type Box = { top: number; left: number; width: number; height: number }
type Placement = { top: number; left: number }

const gap = 12
const margin = 12
const ringPadding = 6

function visibleTarget(selectors: string[]) {
  for (const selector of selectors) {
    const element = document.querySelector<HTMLElement>(selector)
    if (!element) continue
    const rect = element.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) return element
  }
  return null
}

function sameBox(a: Box | null, b: Box | null) {
  if (!a || !b) return a === b
  return Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5
}

function placeCard(target: Box | null, card: { width: number; height: number }): Placement {
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const clampLeft = (left: number) => Math.min(Math.max(left, margin), viewportWidth - card.width - margin)
  const clampTop = (top: number) => Math.min(Math.max(top, margin), viewportHeight - card.height - margin)
  if (!target) return { top: clampTop((viewportHeight - card.height) / 2), left: clampLeft((viewportWidth - card.width) / 2) }

  const centredLeft = clampLeft(target.left + target.width / 2 - card.width / 2)
  const centredTop = clampTop(target.top + target.height / 2 - card.height / 2)
  const below = target.top + target.height + gap
  if (below + card.height <= viewportHeight - margin) return { top: below, left: centredLeft }
  const above = target.top - gap - card.height
  if (above >= margin) return { top: above, left: centredLeft }
  const right = target.left + target.width + gap
  if (right + card.width <= viewportWidth - margin) return { top: centredTop, left: right }
  const left = target.left - gap - card.width
  if (left >= margin) return { top: centredTop, left }
  // Large targets such as the globe: sit inside the target, near its lower edge.
  return { top: clampTop(target.top + target.height - card.height - gap * 2), left: centredLeft }
}

type WalkthroughProps = {
  open: boolean
  timeSimulation: boolean
  onClose: (outcome: WalkthroughOutcome) => void
}

export function Walkthrough({ open, timeSimulation, onClose }: WalkthroughProps) {
  const [index, setIndex] = useState(0)
  const steps = useMemo(() => allSteps.filter((item) => timeSimulation || !item.timeSimulation), [timeSimulation])
  const [target, setTarget] = useState<Box | null>(null)
  const [placement, setPlacement] = useState<Placement | null>(null)
  const [phone, setPhone] = useState(() => window.matchMedia(phoneQuery).matches)
  const card = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const step = steps[index]
  const last = index === steps.length - 1

  useEffect(() => {
    if (!open) return
    setIndex(0)
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }, [open])

  useEffect(() => {
    const query = window.matchMedia(phoneQuery)
    const update = () => setPhone(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  // Follow the highlighted control as panels load, resize or scroll.
  useEffect(() => {
    if (!open) return
    let frame = 0
    let current: Box | null = null
    const { targets, phoneTargets } = steps[index]
    const selectors = (phone && phoneTargets) || targets
    const measure = () => {
      const element = visibleTarget(selectors)
      const rect = element?.getBoundingClientRect()
      const next = rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : null
      if (!sameBox(current, next)) {
        current = next
        setTarget(next)
      }
      frame = requestAnimationFrame(measure)
    }
    measure()
    return () => cancelAnimationFrame(frame)
  }, [open, index, phone, steps])

  useLayoutEffect(() => {
    if (!open || !card.current) return
    const { width, height } = card.current.getBoundingClientRect()
    const next = placeCard(target, { width, height })
    setPlacement((previous) => previous && Math.abs(previous.top - next.top) < 0.5 && Math.abs(previous.left - next.left) < 0.5 ? previous : next)
  }, [open, target, index, phone])

  useEffect(() => {
    if (!open) return
    // Wait a moment so focus changes made while the app finishes loading don't take it away.
    const timer = window.setTimeout(() => heading.current?.focus({ preventScroll: true }), 120)
    return () => window.clearTimeout(timer)
  }, [open, index])

  const close = useCallback((outcome: WalkthroughOutcome) => {
    rememberWalkthrough(outcome)
    onClose(outcome)
    const focusTarget = returnFocus.current
    if (focusTarget?.isConnected) requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }))
  }, [onClose])

  if (!open) return null

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close('skipped')
    } else if (event.key === 'ArrowRight' && !(event.target instanceof HTMLInputElement)) {
      event.preventDefault()
      if (last) close('completed')
      else setIndex(index + 1)
    } else if (event.key === 'ArrowLeft' && index > 0 && !(event.target instanceof HTMLInputElement)) {
      event.preventDefault()
      setIndex(index - 1)
    }
  }

  const ring = target && {
    top: target.top - ringPadding,
    left: target.left - ringPadding,
    width: target.width + ringPadding * 2,
    height: target.height + ringPadding * 2,
  }

  return <div className="walkthrough">
    {ring
      ? <div className="walkthrough-spotlight" aria-hidden="true" style={ring}/>
      : <div className="walkthrough-backdrop" aria-hidden="true"/>}
    <div ref={card} className="walkthrough-card" role="dialog" aria-modal="false" aria-labelledby="walkthrough-title"
      aria-describedby="walkthrough-body" onKeyDown={onKeyDown}
      style={placement ? { top: placement.top, left: placement.left } : { visibility: 'hidden' }}>
      <header>
        <span className="walkthrough-progress">
          {index === 0 ? <><Compass size={14} aria-hidden="true"/> Quick tour</> : `Step ${index} of ${steps.length - 1}`}
        </span>
        <button type="button" className="walkthrough-close" aria-label="Skip walkthrough" title="Skip walkthrough"
          onClick={() => close('skipped')}><X size={16}/></button>
      </header>
      <h2 id="walkthrough-title" ref={heading} tabIndex={-1}>{step.title}</h2>
      <p id="walkthrough-body">{(phone && step.phoneBody) || step.body}</p>
      {index > 0 && <div className="walkthrough-dots" aria-hidden="true">
        {steps.slice(1).map((item, dot) => <i key={item.title} className={dot + 1 === index ? 'active' : dot + 1 < index ? 'done' : ''}/>)}
      </div>}
      <footer>
        <button type="button" className="walkthrough-skip" onClick={() => close('skipped')}>
          {index === 0 ? 'Skip' : 'Skip tour'}
        </button>
        <span className="walkthrough-nav">
          {index > 0 && <button type="button" className="walkthrough-back" onClick={() => setIndex(index - 1)}>
            <ArrowLeft size={14} aria-hidden="true"/> Back
          </button>}
          <button type="button" className="walkthrough-next" onClick={() => last ? close('completed') : setIndex(index + 1)}>
            {index === 0 ? <>Show me around <ArrowRight size={14} aria-hidden="true"/></>
              : last ? <>Finish <Check size={14} aria-hidden="true"/></>
                : <>Next <ArrowRight size={14} aria-hidden="true"/></>}
          </button>
        </span>
      </footer>
    </div>
  </div>
}
