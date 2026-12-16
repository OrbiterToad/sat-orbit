import { RadioTower } from 'lucide-react'
import { formatLocalWithUtc } from './format'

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
  const clock = formatLocalWithUtc(arrival, withSeconds ? 'time-seconds' : 'time')
  const days = Math.round((new Date(arrival).setHours(0, 0, 0, 0) - new Date(sentAt).setHours(0, 0, 0, 0)) / 86_400_000)
  return `${clock}${days === 1 ? ' the next day' : days > 1 ? ` ${days} days later` : ''}`
}

/** Round-trip radio delay and arrival times between Earth and a spacecraft, following the simulation clock. */
export function SignalDelaySection({ name, seconds, time }: { name: string; seconds: number | null; time: Date }) {
  if (seconds == null) return null
  return <section aria-labelledby="signal-delay-heading">
    <h2 id="signal-delay-heading" className="section-label details-label"><span className="signal-heading"><RadioTower size={14}/> Signal delay to Earth</span></h2>
    {/* The one-way delay is in the header strip; this adds the round trip and what it means at the current time. */}
    <p className="signal-note">
      The shortest wait for a reply to a command is <b>{formatSignalDelay(2 * seconds)}</b>, there and back at light speed.
      A command sent at {formatArrival(time, 0, seconds < 600)} reaches {name} at {formatArrival(time, seconds, seconds < 600)}.</p>
  </section>
}
