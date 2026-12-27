import { useRetry } from './far/useRetry'
import { LocalTime } from './LocalTime'
import { formatLatitude, formatLongitude, formatNumber, formatPeriod, formatSpeed } from './format'
import { bodyInSentence } from './far/planetBodies'
import { useEffect, useState } from 'react'
import { DiscosCard, MissionSummary, StatusMessage, type MetadataResponse } from './SpacecraftInfo'
import { missionStatusText } from './far/missionStatus'
import { type DeepSpacecraft } from './deepSpace'
import { formatDistance } from './lagrange'
import type { DeepLive } from './far/farLive'
import { SignalDelaySection } from './SignalDelay'

const API = import.meta.env.VITE_API_BASE_URL || '/api'

type PlanetOrbit = {
  planet: string; semi_major_axis_km: number | null; eccentricity: number; inclination_deg: number | null
  period_seconds: number | null; bound: boolean; tags: string[]
}
type SurfaceSite = {
  kind: 'rover' | 'lander'; planet: string; latitude_deg: number; longitude_deg: number; altitude_km: number
}
type Detail = {
  metrics: { planet_orbit: PlanetOrbit | null; surface?: SurfaceSite | null }
  discos: MetadataResponse | null
  discos_message: string | null
}

/**
 * Published landing elevations against Mars's zero level (the MOLA areoid), by Horizons ID. Horizons only gives the
 * distance from the centre, and Mars bulges too much for that to say how high a site is. All are below zero.
 */
const LANDING_ELEVATION_KM: Record<number, number> = {
  [-76]: -4.5, // Curiosity
  [-189]: -2.6, // InSight
  [-254]: -1.9, // Spirit
}

export function DeepSpaceDetails({ spacecraft, live, time, windowAt, fetchedAt, message }: {
  spacecraft: DeepSpacecraft; live: DeepLive; time: Date; windowAt: string; fetchedAt: string | null; message: string
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [detailError, setDetailError] = useState('')
  const day = time.toISOString().slice(0, 10)

  const { attempt, retryLater } = useRetry()
  useEffect(() => {
    const controller = new AbortController()
    setDetailError('')
    fetch(`${API}/deep-space/spacecraft/${spacecraft.id}?at=${day}T12:00:00Z&window_at=${windowAt}`, { signal: controller.signal })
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
  const orbit = detail?.metrics.planet_orbit
  const site = detail?.metrics.surface
  return <>
    {/* From Earth, signal delay and From Sun are the header's three numbers, so they are not repeated here. */}
    {(message || !live) && <StatusMessage message={message || 'Loading Horizons ephemeris…'} error={Boolean(message)}/>}
    <DiscosCard entry={detail?.discos} error={Boolean(detailError)}
      message={detailError || detail?.discos_message ||
        (detail?.discos && !detail.discos.available ? 'No ESA metadata record matches this COSPAR ID.' : detail ? '' : 'Loading ESA metadata…')}
      note={<p className="lagrange-note">{missionStatusText(spacecraft.id, metadata?.active)}</p>}/>
    <MissionSummary url={`${API}/far/spacecraft/${spacecraft.id}/mission-summary`}/>
    {site && <section aria-label="Landing site">
      <dl className="metric-grid">
        <div className="metric"><dt>Latitude</dt><dd>{formatLatitude(site.latitude_deg)}</dd></div>
        <div className="metric"><dt>Longitude</dt><dd>{formatLongitude(site.longitude_deg)}</dd></div>
        {spacecraft.id in LANDING_ELEVATION_KM && <div className="metric"><dt>Landing elevation</dt>
          <dd>{`−${Math.abs(LANDING_ELEVATION_KM[spacecraft.id]).toFixed(1)} km`}</dd></div>}
      </dl>
    </section>}
    {orbit && <section aria-labelledby="planet-orbit-heading">
      <h2 id="planet-orbit-heading" className="section-label details-label">Orbit around {bodyInSentence(orbit.planet.toLowerCase())}</h2>
      {orbit.tags.includes('AO') && <p className="orbit-type-line"><span className="orbit-tag">AO</span> <b>Areostationary.</b> One orbit per Mars day over Mars’ equator, so it hangs over one spot.</p>}
      <dl className="metric-grid">
        <div className="metric"><dt>Period</dt><dd>{orbit.period_seconds ? formatPeriod(orbit.period_seconds / 60) : 'Unbound'}</dd></div>
        <div className="metric"><dt>Eccentricity</dt><dd>{orbit.eccentricity.toFixed(4)}</dd></div>
        <div className="metric"><dt>Semi-major axis</dt><dd>{orbit.semi_major_axis_km ? formatDistance(orbit.semi_major_axis_km) : '—'}</dd></div>
        <div className="metric"><dt>Inclination</dt><dd>{orbit.inclination_deg != null ? `${orbit.inclination_deg.toFixed(2)}°` : '—'}</dd></div>
      </dl>
    </section>}
    <section aria-label="Speed">
      <dl className="metric-grid">
        <div className="metric"><dt>Speed around the Sun</dt><dd>{live?.heliocentricSpeed != null ? formatSpeed(live.heliocentricSpeed) : '—'}</dd></div>
        <div className="metric"><dt>Speed from Earth</dt><dd>{live?.relativeSpeed != null ? formatSpeed(live.relativeSpeed) : '—'}</dd></div>
      </dl>
      <p className="metadata-credit"><a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons ephemeris</a>
        {fetchedAt && <> · fetched <LocalTime value={fetchedAt}/></>}</p>
    </section>
    <SignalDelaySection name={spacecraft.name} seconds={live?.lightSeconds ?? null} time={time}/>
  </>
}
