/**
 * Shared display formats, so every panel writes times and numbers the same way.
 *
 * Numbers: thousands with commas and a dot for decimals ("404,503 km", "6,161 kg"),
 * whatever the browser locale, to match the English interface.
 * Times: the visitor's local time zone first, with UTC alongside, like the top bar clock.
 */

const NUMBER_LOCALE = 'en-US'
const numberFormats = new Map<number, Intl.NumberFormat>()

/** A number with comma thousands separators and exactly `digits` decimals. */
export function formatNumber(value: number, digits = 0) {
  let format = numberFormats.get(digits)
  if (!format) {
    format = new Intl.NumberFormat(NUMBER_LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    numberFormats.set(digits, format)
  }
  return format.format(value)
}

/** A number with comma thousands separators and at most `digits` decimals (trailing zeros dropped). */
export function formatNumberUpTo(value: number, digits: number) {
  return value.toLocaleString(NUMBER_LOCALE, { maximumFractionDigits: digits })
}

export type TimeStyle = 'date-time' | 'day-time-seconds' | 'time' | 'time-seconds'

const fields: Record<TimeStyle, Intl.DateTimeFormatOptions> = {
  'date-time': { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' },
  'day-time-seconds': { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' },
  time: { hour: '2-digit', minute: '2-digit' },
  'time-seconds': { hour: '2-digit', minute: '2-digit', second: '2-digit' },
}

const formats = new Map<string, Intl.DateTimeFormat>()
const dateTimeFormat = (style: TimeStyle, utc: boolean) => {
  const key = `${style}:${utc}`
  let format = formats.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat('en-GB', {
      ...fields[style], hourCycle: 'h23', timeZoneName: 'short', ...(utc ? { timeZone: 'UTC' } : {}),
    })
    formats.set(key, format)
  }
  return format
}

const asDate = (value: Date | string | number) => value instanceof Date ? value : new Date(value)

/** Local time with its zone, for example "15 Dec 2026, 17:25 CET". */
export const formatLocal = (value: Date | string | number, style: TimeStyle = 'date-time') =>
  dateTimeFormat(style, false).format(asDate(value))

/** The same moment in UTC, for example "15 Dec 2026, 16:25 UTC". */
export const formatUtc = (value: Date | string | number, style: TimeStyle = 'date-time') =>
  dateTimeFormat(style, true).format(asDate(value))

/** Whether the visitor's local zone is UTC itself, so a second UTC reading would repeat the first. */
export const localIsUtc = (value: Date | string | number = Date.now()) => asDate(value).getTimezoneOffset() === 0

/** "17:25 CET (16:25 UTC)" as plain text, for sentences and calendar descriptions. */
export const formatLocalWithUtc = (value: Date | string | number, style: TimeStyle = 'date-time') =>
  localIsUtc(value) ? formatUtc(value, style) : `${formatLocal(value, style)} (${formatUtc(value, style === 'date-time' ? 'time' : style === 'day-time-seconds' ? 'time-seconds' : style)})`
