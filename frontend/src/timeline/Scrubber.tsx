import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatWith } from '../format'
import { timeTicks, type TickScale } from './timeTicks'

export type ScrubberRange = {
  /** How far the scrubber reaches either side of its centre. */
  seconds: number
  /** The step while dragging, fine enough for the thumb to follow the pointer. */
  dragStep: number
  /** The step for the arrow keys. */
  keyStep: number
  scale: TickScale
  start: string
  end: string
  span: string
}

const previewFormats: Record<TickScale, Intl.DateTimeFormat> = {
  minutes: new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }),
  hours: new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  days: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  months: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
}

/** "+12 min", "−3.5 h" or "+41 d" from the real present, or "now". */
function offsetFromNow(milliseconds: number) {
  const minutes = Math.abs(milliseconds) / 60_000
  if (minutes < 0.5) return 'now'
  const sign = milliseconds < 0 ? '−' : '+'
  if (minutes < 90) return `${sign}${Math.round(minutes)} min`
  if (minutes < 48 * 60) return `${sign}${(minutes / 60).toFixed(1)} h`
  return `${sign}${Math.round(minutes / 1440)} d`
}

type Props = {
  range: ScrubberRange
  /** The moment in the middle of the scrubber. */
  center: number
  /** Whether the middle is the present, rather than a chosen time. */
  centeredOnNow: boolean
  now: number
  /** The simulated moment, and its distance from the middle in whole seconds. */
  time: number
  offset: number
  /** Glide between the clock's one-second ticks. */
  glide: boolean
  onScrub: (offset: number) => void
}

/** The draggable time line: round local times below it, the present marked on it, and the time under the pointer above it. */
export function Scrubber({ range, center, centeredOnNow, now, time, offset, glide, onScrub }: Props) {
  const [dragging, setDragging] = useState(false)
  const [hoverOffset, setHoverOffset] = useState<number | null>(null)
  const clamp = (seconds: number) => Math.max(-range.seconds, Math.min(range.seconds, seconds))
  const percent = (seconds: number) => ((clamp(seconds) + range.seconds) / (2 * range.seconds)) * 100
  const value = clamp(offset)
  const thumb = percent(value)
  const nowOffset = (now - center) / 1000
  const present = percent(nowOffset)
  const describe = (moment: number) => ({ time: formatWith(previewFormats[range.scale], moment), offset: offsetFromNow(moment - now) })
  const previewOffset = dragging ? value : hoverOffset
  const preview = previewOffset === null ? null : describe(dragging ? time : center + previewOffset * 1000)
  const spoken = describe(time)

  const hover = (event: PointerEvent<HTMLInputElement>) => {
    if (event.pointerType !== 'mouse') return
    // The input reaches half a thumb past the line at both ends.
    const line = event.currentTarget.parentElement!.getBoundingClientRect()
    setHoverOffset(clamp(((event.clientX - line.left) / line.width * 2 - 1) * range.seconds))
  }
  const stepWithKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
    if (!direction) return
    event.preventDefault()
    onScrub(clamp(value + direction * range.keyStep))
  }

  return <div className="timeline-track">
    <span className="tick-label start">{range.start}</span>
    <div className="scrubber" data-dragging={dragging} data-glide={glide}>
      <input className="timeline-slider" type="range" min={-range.seconds} max={range.seconds} step={range.dragStep} value={value}
        aria-label={`Simulation time within ${range.span} of ${centeredOnNow ? 'now' : 'the chosen time'}`}
        aria-valuetext={`${spoken.time}, ${spoken.offset}`}
        onChange={(event) => onScrub(Number(event.target.value))}
        onKeyDown={stepWithKeys}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          setDragging(true)
        }}
        onLostPointerCapture={() => setDragging(false)}
        onPointerMove={hover} onPointerLeave={() => setHoverOffset(null)}/>
      <div className="scrubber-ticks" aria-hidden="true">
        {timeTicks(range.scale, center - range.seconds * 1000, center + range.seconds * 1000).map((tick) =>
          <i key={tick.time} data-major={Boolean(tick.label)} data-minor-label={tick.minor}
            style={{ left: `${percent((tick.time - center) / 1000)}%` }}>{tick.label && <span>{tick.label}</span>}</i>)}
      </div>
      {/* Remounted when the scrubber re-centres or changes range, so the thumb doesn't glide across the change. */}
      <div className="scrubber-line" key={`${range.seconds}:${centeredOnNow ? 'now' : center}`} aria-hidden="true">
        <div className="scrubber-fill" style={{ left: `${Math.min(present, thumb)}%`, right: `${100 - Math.max(present, thumb)}%` }}/>
        {Math.abs(nowOffset) <= range.seconds && <i className="scrubber-now" style={{ left: `${present}%` }}/>}
        <span className="scrubber-thumb" style={{ left: `${thumb}%` }}/>
      </div>
      {preview && previewOffset !== null && <div className="scrubber-preview" aria-hidden="true" style={{ left: `${percent(previewOffset)}%` }}>
        {preview.time} <small>{preview.offset}</small>
      </div>}
    </div>
    <span className="tick-label end">{range.end}</span>
  </div>
}
