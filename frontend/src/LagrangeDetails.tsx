import { useRetry } from './far/useRetry'
import { LocalTime } from './LocalTime'
import { useEffect, useState } from 'react'
import { DiscosCard, MissionSummary, StatusMessage, type MetadataResponse } from './SpacecraftInfo'
import { missionStatusText } from './far/missionStatus'
import { formatDistance, type LagrangeSpacecraft } from './lagrange'
import type { LagrangeLive } from './far/farLive'
import { SignalDelaySection, signalSeconds } from './SignalDelay'

const API = import.meta.env.VITE_API_BASE_URL || '/api'

type Detail = {
  metrics: { orbit_extent_km: { x: number; y: number; z: number }; fetched_at: string; cache_stale: boolean }
  discos: MetadataResponse | null
  discos_message: string | null
}

const ageHours = (value: string, now: number) => Math.max(0, (now - Date.parse(value)) / 3_600_000)

export function LagrangeDetails({ spacecraft, live, time, windowAt, fetchedAt, trajectoryError }: {
  spacecraft: LagrangeSpacecraft
  live: LagrangeLive
  time: Date
  windowAt: string
  fetchedAt: string | null
  trajectoryError: string
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [detailError, setDetailError] = useState('')
  const day = time.toISOString().slice(0, 10)

  const { attempt, retryLater } = useRetry()
  useEffect(() => {
    const controller = new AbortController()
    setDetailError('')
    fetch(`${API}/lagrange/spacecraft/${spacecraft.id}?at=${day}T12:00:00Z&window_at=${windowAt}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 503 ? 'JPL Horizons is temporarily unavailable.' : 'Spacecraft details are unavailable.')
        return await response.json() as Detail
      })
      .then((data) => { if (!controller.signal.aborted) setDetail(data) })
      .catch((error) => {
        if (controller.signal.aborted) return
        // A lost connection throws a TypeError with the browser's own wording.
        setDetailError(error instanceof Error && !(error instanceof TypeError) ? error.message : 'Spacecraft details are unavailable.')
        if (error instanceof TypeError) retryLater(error)
      })
    return () => controller.abort()
  }, [spacecraft.id, day, windowAt, attempt, retryLater])

  const metadata = detail?.discos?.metadata
  const extent = detail?.metrics.orbit_extent_km
  const now = Date.now()
  return <>
    {/* From Earth, signal delay and the distance from its point are the header's three numbers, so they are not repeated here. */}
    {(trajectoryError || !live) && <StatusMessage message={trajectoryError || 'Loading Horizons ephemeris…'} error={Boolean(trajectoryError)}/>}
    <DiscosCard entry={detail?.discos} error={Boolean(detailError)}
      message={detailError || detail?.discos_message ||
        (detail?.discos && !detail.discos.available ? 'No ESA metadata record matches this COSPAR ID.' : detail ? '' : 'Loading ESA metadata…')}
      note={<p className="lagrange-note">{missionStatusText(spacecraft.id, metadata?.active)}</p>}/>
    <MissionSummary url={`${API}/far/spacecraft/${spacecraft.id}/mission-summary`}/>
    <section aria-label="Speed and orbit">
      <dl className="metric-grid">
        <div className="metric"><dt>Speed from Earth</dt><dd>{live?.speed != null ? `${live.speed.toFixed(3)} km/s` : '—'}</dd></div>
        <div className="metric"><dt>Orbit width × height</dt><dd>{extent ? `${formatDistance(extent.y)} × ${formatDistance(extent.z)}` : '—'}</dd></div>
        <div className="metric"><dt>Orbit depth</dt><dd>{extent ? formatDistance(extent.x) : '—'}</dd></div>
      </dl>
      <p className="metadata-credit"><a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons ephemeris</a>
        {fetchedAt && <> · fetched <LocalTime value={fetchedAt}/> · {ageHours(fetchedAt, now) < 1 ? 'under an hour old' : `${ageHours(fetchedAt, now).toFixed(0)} h old`}</>}</p>
    </section>
    <SignalDelaySection name={spacecraft.name} seconds={live ? signalSeconds(live.distanceFromEarth) : null} time={time}/>
  </>
}
