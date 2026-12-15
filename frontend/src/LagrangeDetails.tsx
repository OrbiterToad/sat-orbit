import { useEffect, useState, type ReactNode } from 'react'
import { LocateFixed, Orbit } from 'lucide-react'
import { DiscosCard, MissionSummary, type MetadataResponse } from './SpacecraftInfo'
import { missionStatusText } from './far/missionStatus'
import {
  distanceBetween, formatDistance, interpolateSeries, magnitude,
  type LagrangeClass, type LagrangeSpacecraft, type RotatingSeries,
} from './lagrange'
import { SignalDelaySection, formatSignalDelay, signalSeconds } from './SignalDelay'

const API = import.meta.env.VITE_API_BASE_URL || '/api'

type Detail = {
  metrics: { orbit_extent_km: { x: number; y: number; z: number }; fetched_at: string; cache_stale: boolean }
  discos: MetadataResponse | null
  discos_message: string | null
}

const formatUtc = (value: string) => `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value))} UTC`
const ageHours = (value: string, now: number) => Math.max(0, (now - Date.parse(value)) / 3_600_000)

export type LagrangeLive = { distanceFromEarth: number; distanceFromL1: number | null; distanceFromL2: number | null; speed: number | null } | null

export function lagrangeLive(
  series: RotatingSeries | undefined, speeds: RotatingSeries | undefined,
  points: Partial<Record<LagrangeClass, RotatingSeries>>, time: number,
): LagrangeLive {
  const position = series && interpolateSeries(series, time)
  if (!position) return null
  const l1 = points.L1 && interpolateSeries(points.L1, time)
  const l2 = points.L2 && interpolateSeries(points.L2, time)
  const speed = speeds && interpolateSeries(speeds, time)
  return {
    distanceFromEarth: magnitude(position),
    distanceFromL1: l1 ? distanceBetween(position, l1) : null,
    distanceFromL2: l2 ? distanceBetween(position, l2) : null,
    speed: speed ? speed[0] : null,
  }
}

export function LagrangeHeader({ spacecraft, live, share }: { spacecraft: LagrangeSpacecraft; live: LagrangeLive; share?: ReactNode }) {
  const pointDistance = spacecraft.classification === 'L1' ? live?.distanceFromL1 : live?.distanceFromL2
  return <>
    <div className="object-title">
      <div>
        <h1>{spacecraft.name}</h1>
        <div className="object-sub">Horizons {spacecraft.id} <i>·</i> Sun–Earth {spacecraft.classification}
          {spacecraft.cospar_id && <> <i>·</i> {spacecraft.cospar_id}</>}</div>
      </div>
      {share}
    </div>
    <dl className="object-measurements">
      <div><dt>From Earth</dt><dd>{live ? formatDistance(live.distanceFromEarth) : '—'}</dd></div>
      <div><dt>Signal delay</dt><dd>{live ? formatSignalDelay(signalSeconds(live.distanceFromEarth)) : '—'}</dd></div>
      <div><dt>From {spacecraft.classification}</dt><dd>{pointDistance != null ? formatDistance(pointDistance) : '—'}</dd></div>
    </dl>
  </>
}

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

  useEffect(() => {
    const controller = new AbortController()
    setDetailError('')
    fetch(`${API}/lagrange/spacecraft/${spacecraft.id}?at=${day}T12:00:00Z&window_at=${windowAt}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 503 ? 'JPL Horizons is temporarily unavailable.' : 'Spacecraft details are unavailable.')
        return await response.json() as Detail
      })
      .then((data) => { if (!controller.signal.aborted) setDetail(data) })
      .catch((error) => { if (!controller.signal.aborted) setDetailError(error instanceof Error ? error.message : 'Spacecraft details are unavailable.') })
    return () => controller.abort()
  }, [spacecraft.id, day, windowAt])

  const metadata = detail?.discos?.metadata
  const extent = detail?.metrics.orbit_extent_km
  const now = Date.now()
  return <>
    <div className="position-card">
      <div className="card-head"><span><LocateFixed size={14}/> Ephemeris position</span><span className="live-text">Horizons</span></div>
      <p className="status-message" role="status">{trajectoryError || (live ? '' : 'Loading Horizons ephemeris…')}</p>
      <div className="coords-grid">
        <div><small>From L1</small><strong>{live?.distanceFromL1 != null ? formatDistance(live.distanceFromL1) : '—'}</strong></div>
        <div><small>From L2</small><strong>{live?.distanceFromL2 != null ? formatDistance(live.distanceFromL2) : '—'}</strong></div>
      </div>
    </div>
    <SignalDelaySection name={spacecraft.name} seconds={live ? signalSeconds(live.distanceFromEarth) : null} time={time}/>
    <DiscosCard entry={detail?.discos} error={Boolean(detailError)}
      message={detailError || detail?.discos_message ||
        (detail?.discos && !detail.discos.available ? 'No ESA metadata record matches this COSPAR ID.' : detail ? '' : 'Loading ESA metadata…')}
      note={<p className="lagrange-note">{missionStatusText(spacecraft.id, metadata?.active)} Horizons keeps predicting paths for silent spacecraft, so having a position does not mean it is still operating.</p>}/>
    <MissionSummary url={`${API}/far/spacecraft/${spacecraft.id}/mission-summary`}/>
    <section aria-labelledby="lagrange-details-heading">
      <h2 id="lagrange-details-heading" className="section-label details-label">Calculated from Horizons</h2>
      <dl className="metric-grid">
        <div className="metric"><dt>From Earth</dt><dd>{live ? formatDistance(live.distanceFromEarth) : '—'}</dd><dd>Distance from Earth’s centre.</dd></div>
        <div className="metric"><dt>Speed</dt><dd>{live?.speed != null ? `${live.speed.toFixed(3)} km/s` : '—'}</dd><dd>Speed relative to Earth, not rotating with it.</dd></div>
        <div className="metric"><dt>Orbit size</dt><dd>{extent ? `${formatDistance(extent.y)} × ${formatDistance(extent.z)}` : '—'}</dd><dd>Width (y) × height (z) of the path around {spacecraft.classification} over ±60 days.</dd></div>
        <div className="metric"><dt>Depth</dt><dd>{extent ? formatDistance(extent.x) : '—'}</dd><dd>Extent along the Sun–Earth line over the same window.</dd></div>
      </dl>
    </section>
    <section className="about-card">
      <h3><Orbit size={14}/> Sun–Earth rotating view</h3>
      <p>The camera turns with the line from the Sun to Earth, so L1 and L2 stay put and halo orbits appear as loops. The path is a JPL Horizons ephemeris, interpolated between hourly samples.</p>
      <p className="metadata-credit"><a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons ephemeris</a>
        {fetchedAt && <> · fetched {formatUtc(fetchedAt)} · {ageHours(fetchedAt, now) < 1 ? 'under an hour old' : `${ageHours(fetchedAt, now).toFixed(0)} h old`}</>}</p>
    </section>
  </>
}
