import { formatLocal, formatUtc, localIsUtc, type TimeStyle } from './format'

const utcStyle: Record<TimeStyle, TimeStyle> = {
  'date-time': 'time', 'day-time-seconds': 'time-seconds', time: 'time', 'time-seconds': 'time-seconds',
}

/** A moment in the visitor's local time, followed by the same moment in UTC in muted text. */
export function LocalTime({ value, style = 'date-time' }: { value: Date | string | number; style?: TimeStyle }) {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return <>—</>
  const iso = date.toISOString()
  if (localIsUtc(date)) return <time dateTime={iso}>{formatUtc(date, style)}</time>
  return <><time dateTime={iso} title={formatUtc(date, 'date-time')}>{formatLocal(date, style)}</time>
    <small className="utc-time"><span className="utc-separator"> · </span>{formatUtc(date, utcStyle[style])}</small></>
}
