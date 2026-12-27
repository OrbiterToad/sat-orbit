import { formatDirection } from '../PassSkyChart'
import { formatLocalWithUtc } from '../format'
import { useSyncExternalStore } from 'react'
import { countUse } from '../usage/usageCounts'

/** A reminder for one pass of one satellite over one observer. */
export type PassAlert = {
  id: string
  satelliteName: string
  stationName: string
  rise: string
  peak: string
  set: string | null
  maxElevation: number
  peakAzimuth: number
  /** How many minutes before rise the reminder fires. */
  leadMinutes: number
}

const storageKey = 'sat-orbit.pass-alerts'
const leadKey = 'sat-orbit.pass-alert-lead'
export const leadChoices = [2, 5, 10, 15, 30] as const

/**
 * How far two predictions of one pass can differ. Each answer from the server moves the rise by a second or two, and
 * newer orbital elements by more, while the next pass of the same satellite is over an hour away.
 */
const SAME_PASS_MS = 10 * 60_000

const samePass = (first: PassAlert, second: Pick<PassAlert, 'satelliteName' | 'stationName' | 'rise'>) =>
  first.satelliteName === second.satelliteName && first.stationName === second.stationName &&
  Math.abs(Date.parse(first.rise) - Date.parse(second.rise)) < SAME_PASS_MS

/** The reminder set for this pass, if any. */
export const findPassAlert = (list: PassAlert[], pass: Pick<PassAlert, 'satelliteName' | 'stationName' | 'rise'>) =>
  list.find((alert) => samePass(alert, pass))

export const alertId = (satelliteName: string, stationName: string, rise: string) => `${satelliteName}|${stationName}|${rise}`
const fireAt = (alert: PassAlert) => Date.parse(alert.rise) - alert.leadMinutes * 60_000

let alerts: PassAlert[] = load()
/** Reminders that have fired and are still shown in the app. */
let fired: PassAlert[] = []
const MAX_TIMEOUT_MS = 2 ** 31 - 1
const timers = new Map<string, number>()
const listeners = new Set<() => void>()
let snapshot = { alerts, fired }

function load(): PassAlert[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(saved)) return []
    // Drop reminders for passes that have already set.
    return (saved as PassAlert[]).filter((alert) => typeof alert?.id === 'string' && Date.parse(alert.set ?? alert.rise) > Date.now())
      // Earlier versions could save one pass twice.
      .filter((alert, index, kept) => kept.findIndex((other) => samePass(other, alert)) === index)
  } catch {
    return []
  }
}

function emit() {
  snapshot = { alerts, fired }
  try { localStorage.setItem(storageKey, JSON.stringify(alerts)) } catch { /* storage full or blocked */ }
  listeners.forEach((listener) => listener())
}

function notify(alert: PassAlert) {
  fired = [...fired.filter((item) => item.id !== alert.id), alert]
  alerts = alerts.filter((item) => item.id !== alert.id)
  timers.delete(alert.id)
  emit()
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  // A phone can pause the page and only run this long after the pass.
  if (Date.parse(alert.set ?? alert.peak) < Date.now()) return
  const minutes = Math.max(0, Math.round((Date.parse(alert.rise) - Date.now()) / 60_000))
  void showNotification(`${alert.satelliteName} rises ${minutes ? `in ${minutes} min` : 'now'}`, {
    body: `Over ${alert.stationName} · peak ${alert.maxElevation.toFixed(0)}° in the ${formatDirection(alert.peakAzimuth)}`,
    tag: alert.id,
    icon: `${import.meta.env.BASE_URL}icon-192.png`,
  })
}

/** Goes through the site's service worker, because Chrome on Android refuses notifications made by the page itself. */
async function showNotification(title: string, options: NotificationOptions) {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    if (registration?.active) return await registration.showNotification(title, options)
    new Notification(title, options)
  } catch {
    // The reminder inside the page still shows.
  }
}

function schedule(alert: PassAlert) {
  window.clearTimeout(timers.get(alert.id))
  const delay = fireAt(alert) - Date.now()
  // setTimeout overflows past ~24.8 days, so a pass further ahead (found by jumping in time) is waited for in steps.
  if (delay > MAX_TIMEOUT_MS) {
    timers.set(alert.id, window.setTimeout(() => schedule(alert), MAX_TIMEOUT_MS))
    return
  }
  timers.set(alert.id, window.setTimeout(() => notify(alert), Math.max(0, delay)))
}

alerts.forEach(schedule)

export function addPassAlert(alert: PassAlert) {
  for (const item of alerts.filter((item) => samePass(item, alert))) {
    window.clearTimeout(timers.get(item.id))
    timers.delete(item.id)
  }
  alerts = [...alerts.filter((item) => !samePass(item, alert)), alert]
  schedule(alert)
  emit()
  countUse('pass_alert')
}

export function removePassAlert(id: string) {
  window.clearTimeout(timers.get(id))
  timers.delete(id)
  alerts = alerts.filter((item) => item.id !== id)
  emit()
}

export function dismissFiredAlert(id: string) {
  fired = fired.filter((item) => item.id !== id)
  emit()
}

export function loadLeadMinutes() {
  try {
    const saved = Number(localStorage.getItem(leadKey))
    if ((leadChoices as readonly number[]).includes(saved)) return saved
  } catch { /* Storage is blocked. */ }
  return 5
}

export function saveLeadMinutes(minutes: number) {
  try { localStorage.setItem(leadKey, String(minutes)) } catch { /* ignore */ }
}

export function usePassAlerts() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, () => snapshot)
}

/** Asks for notification permission if needed. Resolves to whether system notifications can be shown. */
export async function requestNotifications() {
  if (typeof Notification === 'undefined') return false
  if (Notification.permission === 'default') {
    try { await Notification.requestPermission() } catch { return false }
  }
  return Notification.permission === 'granted'
}

const icsTime = (value: string) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const icsText = (value: string) => value.replace(/[\\;,]/g, (character) => `\\${character}`).replace(/\n/g, '\\n')

/** Downloads a calendar event for the pass, with a reminder before it rises. */
export function downloadPassCalendar(alert: PassAlert) {
  const end = alert.set ?? new Date(Date.parse(alert.peak) + Math.max(60_000, Date.parse(alert.peak) - Date.parse(alert.rise))).toISOString()
  const description = `Peak ${alert.maxElevation.toFixed(1)}° at ${formatLocalWithUtc(alert.peak, 'time-seconds')} in the ${formatDirection(alert.peakAzimuth)}.\n${location.origin}${location.pathname}`
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//sat-orbit//Pass alerts//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${icsTime(alert.rise)}-${encodeURIComponent(alert.satelliteName)}-${encodeURIComponent(alert.stationName)}@sat-orbit`,
    `DTSTAMP:${icsTime(new Date().toISOString())}`,
    `DTSTART:${icsTime(alert.rise)}`,
    `DTEND:${icsTime(end)}`,
    `SUMMARY:${icsText(`${alert.satelliteName} pass over ${alert.stationName}`)}`,
    `DESCRIPTION:${icsText(description)}`,
    `LOCATION:${icsText(alert.stationName)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(`${alert.satelliteName} rises soon`)}`, `TRIGGER:-PT${alert.leadMinutes}M`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ]
  // RFC 5545 folds lines longer than 75 octets; 60 characters keeps multi-byte names safe.
  const folded = lines.map((line) => line.match(/.{1,60}/gu)?.join('\r\n ') ?? line)
  const url = URL.createObjectURL(new Blob([folded.join('\r\n')], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${alert.satelliteName}-pass-${icsTime(alert.rise)}.ics`.replace(/[^\w.-]+/g, '-')
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
