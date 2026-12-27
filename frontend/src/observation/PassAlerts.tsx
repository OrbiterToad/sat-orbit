import { formatLocal, formatLocalWithUtc } from '../format'
import { formatDirection } from '../PassSkyChart'
import './pass-reminders.css'
import { useState } from 'react'
import { Bell, BellRing, CalendarPlus, X } from 'lucide-react'
import type { PassPrediction } from '../UpcomingPasses'
import {
  addPassAlert, alertId, findPassAlert, dismissFiredAlert, downloadPassCalendar, leadChoices, loadLeadMinutes, removePassAlert,
  requestNotifications, saveLeadMinutes, usePassAlerts, type PassAlert,
} from './passAlerts'

export type PassAlertContext = { satelliteName: string; stationName: string }

/** The "Remind me" lead-time picker shown in the pass toolbar. */
export function useLeadMinutes() {
  const [leadMinutes, setLead] = useState(loadLeadMinutes)
  const setLeadMinutes = (minutes: number) => {
    setLead(minutes)
    saveLeadMinutes(minutes)
  }
  return [leadMinutes, setLeadMinutes] as const
}

export function LeadTimeSelect({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  return <label>Remind me<select value={value} onChange={(event) => onChange(Number(event.target.value))}>
    {leadChoices.map((minutes) => <option key={minutes} value={minutes}>{minutes} min before</option>)}
  </select></label>
}

/** Reminder and calendar buttons for one pass. Reminders run on real time, not simulation time. */
export function PassAlertActions({ pass, context, leadMinutes }: { pass: PassPrediction; context: PassAlertContext; leadMinutes: number }) {
  const { alerts } = usePassAlerts()
  const [note, setNote] = useState('')
  const id = alertId(context.satelliteName, context.stationName, pass.rise_time)
  const existing = findPassAlert(alerts, { satelliteName: context.satelliteName, stationName: context.stationName, rise: pass.rise_time })
  const now = Date.now()
  const over = Date.parse(pass.set_time ?? pass.peak_time) <= now
  const risen = Date.parse(pass.rise_time) <= now
  const alert: PassAlert = {
    id, satelliteName: context.satelliteName, stationName: context.stationName,
    rise: pass.rise_time, peak: pass.peak_time, set: pass.set_time,
    maxElevation: pass.max_elevation_deg, peakAzimuth: pass.azimuth_at_peak_deg, leadMinutes,
  }

  const toggle = async () => {
    if (existing) {
      removePassAlert(existing.id)
      setNote('')
      return
    }
    const system = await requestNotifications()
    addPassAlert(alert)
    if (Date.parse(pass.rise_time) - leadMinutes * 60_000 <= Date.now()) return setNote(`This pass rises in under ${leadMinutes} min.`)
    setNote(system
      ? `Reminder set ${leadMinutes} min before rise. Keep this tab open.${window.matchMedia('(pointer: coarse)').matches ? ' Phones can pause a page in the background, so add later passes to your calendar.' : ''}`
      : `Reminder set in this tab only${typeof Notification !== 'undefined' && Notification.permission === 'denied' ? ' (notifications are blocked)' : ''}. Keep it open, or add the pass to your calendar.`)
  }

  return <div className="pass-alert-actions">
    <button type="button" className={existing ? 'active' : ''} aria-pressed={Boolean(existing)} disabled={over || (risen && !existing)}
      onClick={() => void toggle()}>
      {existing ? <BellRing size={13}/> : <Bell size={13}/>}{existing ? `Reminder ${existing.leadMinutes} min before` : over ? 'Already over' : risen ? 'Already risen' : 'Remind me'}
    </button>
    {!over && <button type="button" onClick={() => downloadPassCalendar(existing ?? alert)}>
      <CalendarPlus size={13}/>Add to calendar
    </button>}
    {note && <p className="pass-alert-note" role="status">{note}</p>}
  </div>
}


/** Every reminder that is still to come, for any satellite and ground station. */
export function PassReminders() {
  const { alerts } = usePassAlerts()
  if (alerts.length === 0) return null
  const next = [...alerts].sort((first, second) => Date.parse(first.rise) - Date.parse(second.rise))
  return <section className="pass-reminders" aria-labelledby="pass-reminders-title">
    <h2 id="pass-reminders-title">Reminders</h2>
    <ul>
      {next.map((alert) => <li key={alert.id}>
        <p><strong>{alert.satelliteName}</strong>
          <span>{formatLocal(alert.rise)} · {alert.stationName} · {alert.leadMinutes} min before</span></p>
        <button type="button" aria-label={`Cancel reminder for ${alert.satelliteName}, ${formatLocal(alert.rise)}`} onClick={() => removePassAlert(alert.id)}><X size={15}/></button>
      </li>)}
    </ul>
  </section>
}

/** In-app reminders that have fired. Shown even where the browser can't show system notifications. */
export function PassAlertToasts() {
  const { fired } = usePassAlerts()
  if (fired.length === 0) return null
  return <div className="pass-alert-toasts" role="alert">
    {fired.map((alert) => <div key={alert.id} className="pass-alert-toast">
      <BellRing size={16}/>
      <p><strong>{alert.satelliteName} rises at {formatLocalWithUtc(alert.rise, 'time')}</strong>
        <small>Over {alert.stationName} · peak {alert.maxElevation.toFixed(0)}° in the {formatDirection(alert.peakAzimuth)}</small></p>
      <button type="button" aria-label="Dismiss reminder" onClick={() => dismissFiredAlert(alert.id)}><X size={15}/></button>
    </div>)}
  </div>
}
