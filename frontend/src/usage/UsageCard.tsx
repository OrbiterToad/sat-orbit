import { useEffect, useState } from 'react'
import { BarChart3 } from 'lucide-react'
import { API } from '../api'
import { formatDate, formatNumber } from '../format'
import { trackingDeclined } from './usageCounts'
import './usage.css'

type UsageSummary = {
  days: number
  since: string | null
  visits: number
  features: { id: string; label: string; count: number }[]
}

const SHOWN = 8

/** A quiet About-tab card with how often each feature was used, and what is (not) counted. */
export function UsageCard() {
  const [summary, setSummary] = useState<UsageSummary | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    fetch(`${API}/usage?days=30`, { credentials: 'omit' })
      .then((response) => response.ok ? response.json() as Promise<UsageSummary> : Promise.reject(new Error(String(response.status))))
      .then((data) => { if (!cancelled) setSummary(data) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [])
  const top = summary?.features.slice(0, SHOWN) ?? []
  const most = top[0]?.count ?? 1
  return <details className="about-card usage-card">
    <summary><h3><BarChart3 size={14}/> How the site is used</h3></summary>
    {failed ? <p>Usage counts are unavailable right now.</p> : !summary ? <p role="status">Loading usage counts…</p> : <>
      <p className="usage-visits">{formatNumber(summary.visits)} {summary.visits === 1 ? 'visit' : 'visits'} in the last {summary.days} days{summary.since && summary.since > new Date(Date.now() - (summary.days - 1) * 86_400_000).toISOString().slice(0, 10) ? ` (counting since ${formatDate(summary.since)})` : ''}.</p>
      {top.length > 0 ? <ol className="usage-list">
        {top.map((feature) => <li key={feature.id}>
          <span className="usage-label">{feature.label}</span>
          <span className="usage-bar" aria-hidden="true"><i style={{ width: `${Math.max(4, feature.count / most * 100)}%` }}/></span>
          <span className="usage-count">{formatNumber(feature.count)}</span>
        </li>)}
      </ol> : <p>No features counted yet.</p>}
    </>}
    <p className="usage-privacy">Each feature adds one to a daily total, at most once per visit. No cookies, IP addresses or identifiers are kept{trackingDeclined() ? ', and your browser asks not to be tracked, so nothing is sent from it' : ''}. The totals are public in the <a href="https://github.com/OrbiterToad/sat-orbit/blob/usage-data/usage_counts.json" target="_blank" rel="noreferrer">repository</a>.</p>
  </details>
}
