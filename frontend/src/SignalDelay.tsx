import { RadioTower } from 'lucide-react'

/** Speed of light in vacuum, km/s. */
export const LIGHT_KM_S = 299_792.458

export const signalSeconds = (distanceKm: number) => distanceKm / LIGHT_KM_S

/** Light-time as a short clock-style string: "5.1 s", "12 min 34 s", "23 h 12 min". */
export function formatSignalDelay(seconds: number) {
  if (seconds < 1) return `${(seconds * 1000).toFixed(0)} ms`
  if (seconds < 60) return `${seconds.toFixed(1)} s`
  const whole = Math.round(seconds)
  if (whole < 3_600) return `${Math.floor(whole / 60)} min ${whole % 60} s`
  const minutes = Math.round(seconds / 60)
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

const formatArrival = (sentAt: Date, seconds: number, withSeconds: boolean) => {
  const arrival = new Date(sentAt.getTime() + seconds * 1000)
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: withSeconds ? '2-digit' : undefined, timeZone: 'UTC' }).format(arrival)
  const days = Math.round((Date.UTC(arrival.getUTCFullYear(), arrival.getUTCMonth(), arrival.getUTCDate())
    - Date.UTC(sentAt.getUTCFullYear(), sentAt.getUTCMonth(), sentAt.getUTCDate())) / 86_400_000)
  return `${clock} UTC${days === 1 ? ' the next day' : days > 1 ? ` ${days} days later` : ''}`
}

/** One-way and round-trip radio delay between Earth and a spacecraft, following the simulation clock. */
export function SignalDelaySection({ name, seconds, time }: { name: string; seconds: number | null; time: Date }) {
  return <section aria-labelledby="signal-delay-heading">
    <h2 id="signal-delay-heading" className="section-label details-label"><span className="signal-heading"><RadioTower size={14}/> Signal delay to Earth</span></h2>
    <dl className="metric-grid">
      <div className="metric"><dt>One way</dt><dd>{seconds != null ? formatSignalDelay(seconds) : '—'}</dd><dd>Time for a radio signal to cross the gap at light speed.</dd></div>
      <div className="metric"><dt>Round trip</dt><dd>{seconds != null ? formatSignalDelay(2 * seconds) : '—'}</dd><dd>Shortest wait for a reply to a command.</dd></div>
    </dl>
    {seconds != null && <p className="signal-note">A command sent at {formatArrival(time, 0, seconds < 600)} reaches {name} at {formatArrival(time, seconds, seconds < 600)}.
      What we see of it now left it {formatSignalDelay(seconds)} ago.</p>}
  </section>
}
