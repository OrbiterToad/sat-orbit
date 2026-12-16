import { useEffect, useState } from 'react'
import { Activity } from 'lucide-react'
import { API } from '../api'
import { LocalTime } from '../LocalTime'
import './dataHealth.css'

type SourceStatus = 'ok' | 'stale' | 'failed' | 'unknown' | 'off'

type Source = {
  id: string
  label: string
  provider: string
  data_at: string | null
  last_ok: string | null
  last_failure: string | null
  last_error: string | null
  status: SourceStatus
  note: string | null
}

type Report = { server_started_at: string; checked_at: string; sources: Source[] }

const STATUS_TEXT: Record<SourceStatus, string> = {
  ok: 'Working', stale: 'Data getting old', failed: 'Last try failed', unknown: 'Not used yet', off: 'Off',
}

/** "5 min ago", "3 h ago", "2 days ago". */
function ago(value: string, now: number) {
  const minutes = Math.max(0, Math.round((now - new Date(value).getTime()) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} h ago`
  return `${Math.round(hours / 24)} days ago`
}

function When({ value, now }: { value: string; now: number }) {
  return <><LocalTime value={value}/> <span className="health-ago">({ago(value, now)})</span></>
}

function SourceRow({ source, report, now }: { source: Source; report: Report; now: number }) {
  const failedLast = source.last_failure && (!source.last_ok || source.last_failure > source.last_ok)
  return <li className={`health-row health-${source.status}`}>
    <span className="health-dot" aria-hidden="true"/>
    <div>
      <div className="health-name">{source.label} <span className="health-provider">· {source.provider}</span>
        <span className="sr-only">: {STATUS_TEXT[source.status]}</span></div>
      {source.data_at && <div className="health-line">{source.id === 'usage_save' ? 'Last saved' : source.id === 'horizons' ? 'Trajectory file built' : 'Data from'} <When value={source.data_at} now={now}/></div>}
      {source.last_ok && source.id !== 'usage_save' && <div className="health-line">{source.data_at ? 'Last checked' : 'Last answered'} <When value={source.last_ok} now={now}/></div>}
      {failedLast && source.last_failure && <div className="health-line health-error">Failed <When value={source.last_failure} now={now}/>{source.last_error ? `: ${source.last_error}` : ''}</div>}
      {source.status === 'unknown' && !source.data_at && <div className="health-line">Not used since the server started {ago(report.server_started_at, now)}</div>}
      {source.note && <div className="health-line">{source.note}</div>}
    </div>
  </li>
}

/** A quiet About-tab card: when each outside data source last answered and whether it failed. */
export function DataHealthCard() {
  const [report, setReport] = useState<Report | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setFailed(false)
    fetch(`${API}/status/sources`, { credentials: 'omit' })
      .then((response) => response.ok ? response.json() as Promise<Report> : Promise.reject(new Error(String(response.status))))
      .then((data) => { if (!cancelled) setReport(data) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [open])
  const now = report ? new Date(report.checked_at).getTime() : Date.now()
  const problems = report?.sources.filter((source) => source.status === 'failed' || source.status === 'stale').length ?? 0
  return <details className="about-card health-card" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><h3><Activity size={14}/> Data health</h3></summary>
    {failed ? <p>The backend didn’t answer. It may be waking up; try again in a minute.</p> : !report ? <p role="status">Checking data sources…</p> : <>
      <p className="health-summary">{problems === 0 ? 'All data sources are working.' : `${problems} ${problems === 1 ? 'source needs' : 'sources need'} attention.`}</p>
      <ul className="health-list">{report.sources.map((source) => <SourceRow key={source.id} source={source} report={report} now={now}/>)}</ul>
      <p className="health-footnote">Request results reset when the server restarts after sleeping. Data ages come from saved files and survive restarts.</p>
    </>}
  </details>
}
