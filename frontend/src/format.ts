/**
 * Shared display formats, so every panel writes times and numbers the same way.
 *
 * Numbers: thousands with commas and a dot for decimals ("404,503 km", "6,161 kg"),
 * whatever the browser locale, to match the English interface.
 * Times: the visitor's local time zone first, with UTC alongside, like the top bar clock.
 */

const NUMBER_LOCALE = 'en-US'
const numberFormats = new Map<number, Intl.NumberFormat>()

/** A number with comma thousands separators, exactly `digits` decimals and a true minus sign. */
export function formatNumber(value: number, digits = 0) {
  let format = numberFormats.get(digits)
  if (!format) {
    format = new Intl.NumberFormat(NUMBER_LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    numberFormats.set(digits, format)
  }
  return format.format(value).replace('-', '−')
}

/** A number with comma thousands separators and at most `digits` decimals (trailing zeros dropped). */
export function formatNumberUpTo(value: number, digits: number) {
  return value.toLocaleString(NUMBER_LOCALE, { maximumFractionDigits: digits })
}

/** Every speed on the site: "7.65 km/s". */
export const formatSpeed = (kmPerSecond: number) => `${formatNumber(kmPerSecond, 2)} km/s`

/** How long one orbit takes: "92.9 min", "23.9 h" from two hours up, "13.7 days" from two days up. */
export function formatPeriod(minutes: number) {
  if (minutes < 120) return `${formatNumber(minutes, 1)} min`
  return minutes < 2880 ? `${formatNumber(minutes / 60, 1)} h` : `${formatNumber(minutes / 1440, 1)} days`
}

/** Formats a date with three-letter months throughout; British English alone writes "Sept". */
export const formatWith = (format: Intl.DateTimeFormat, value: Date | number) => format.format(value).replace(/\bSept\b/, 'Sep')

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
  formatWith(dateTimeFormat(style, false), asDate(value))

/** The same moment in UTC, for example "15 Dec 2026, 16:25 UTC". */
export const formatUtc = (value: Date | string | number, style: TimeStyle = 'date-time') =>
  formatWith(dateTimeFormat(style, true), asDate(value))

/** Whether the visitor's local zone is UTC itself, so a second UTC reading would repeat the first. */
export const localIsUtc = (value: Date | string | number = Date.now()) => asDate(value).getTimezoneOffset() === 0

/** "17:25 CET (16:25 UTC)" as plain text, for sentences and calendar descriptions. */
export const formatLocalWithUtc = (value: Date | string | number, style: TimeStyle = 'date-time') =>
  localIsUtc(value) ? formatUtc(value, style) : `${formatLocal(value, style)} (${formatUtc(value, style === 'date-time' ? 'time' : style === 'day-time-seconds' ? 'time-seconds' : style)})`

/** A calendar day, such as "18 Feb 2021", from "2021-02-18" or a full timestamp (read in UTC). */
export function formatDate(value: Date | string | number) {
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : asDate(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return formatWith(dateFormat, date)
}
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** Decimals for every latitude and longitude on the site, about 1 km on Earth. */
const COORDINATE_DIGITS = 2

/** "6.22° N" or "5.00° S". */
export const formatLatitude = (deg: number) => `${Math.abs(deg).toFixed(COORDINATE_DIGITS)}° ${deg < 0 ? 'S' : 'N'}`

/** "101.21° W" or "9.00° W" for an east longitude of 351°: any longitude is folded into ±180° first. */
export function formatLongitude(deg: number) {
  const folded = ((deg + 180) % 360 + 360) % 360 - 180
  return `${Math.abs(folded).toFixed(COORDINATE_DIGITS)}° ${folded < 0 ? 'W' : 'E'}`
}

/** "6.22° N, 101.21° W". */
export const formatLatLon = (latitude: number, longitude: number) => `${formatLatitude(latitude)}, ${formatLongitude(longitude)}`
