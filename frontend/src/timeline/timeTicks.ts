import { formatWith } from '../format'

export type TickScale = 'minutes' | 'hours' | 'days' | 'months'
export type Tick = {
  time: number
  /** Only the major ticks have a label. */
  label?: string
  /** Every other label, dropped where the scrubber is narrow. */
  minor?: boolean
}

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const month = new Intl.DateTimeFormat('en-GB', { month: 'short' })

/** For each scale: the nth tick after the one that starts the period holding `from`, in the visitor's time zone. */
const tickAt: Record<TickScale, (from: Date, index: number) => Date> = {
  minutes: (from, index) => new Date(from.getFullYear(), from.getMonth(), from.getDate(), from.getHours(), index * 5),
  hours: (from, index) => new Date(from.getFullYear(), from.getMonth(), from.getDate(), index),
  days: (from, index) => new Date(from.getFullYear(), from.getMonth(), from.getDate(), index * 6),
  months: (from, index) => new Date(from.getFullYear(), from.getMonth() + Math.floor(index / 2), index % 2 ? 16 : 1),
}

function describe(scale: TickScale, date: Date): Omit<Tick, 'time'> {
  if (scale === 'minutes') {
    return date.getMinutes() % 10 ? {} : { label: clock.format(date), minor: date.getMinutes() % 20 !== 0 }
  }
  if (scale === 'hours') return date.getHours() % 2 ? {} : { label: clock.format(date), minor: date.getHours() % 4 !== 0 }
  if (scale === 'days') {
    const dayNumber = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
    return date.getHours() ? {} : { label: formatWith(day, date), minor: dayNumber % 2 !== 0 }
  }
  if (date.getDate() !== 1) return {}
  return { label: date.getMonth() ? formatWith(month, date) : String(date.getFullYear()), minor: date.getMonth() % 2 !== 0 }
}

/** Ticks on round local times between two moments. */
export function timeTicks(scale: TickScale, from: number, to: number) {
  const ticks: Tick[] = []
  const start = new Date(from)
  let last = -Infinity
  for (let index = 0; index < 200; index++) {
    const date = tickAt[scale](start, index)
    const time = date.getTime()
    if (time > to) break
    // A clock change can map two ticks to one moment.
    if (time >= from && time > last) ticks.push({ time, ...describe(scale, date) })
    last = Math.max(last, time)
  }
  return ticks
}
