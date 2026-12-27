import { useRetry } from './far/useRetry'
import { LocalTime } from './LocalTime'
import { formatLatitude, formatLongitude } from './format'
import { useEffect, useState } from 'react'
import { Orbit } from 'lucide-react'
import { DiscosCard, MissionSummary, StatusMessage, type MetadataResponse } from './SpacecraftInfo'
import { missionStatusText } from './far/missionStatus'
import { type DeepSpacecraft } from './deepSpace'
import { formatDistance } from './lagrange'
import type { DeepLive } from './far/farLive'
import { SurfaceIcon, surfaceLabel } from './far/SurfaceIcons'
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
      note={<p className="lagrange-note">{missionStatusText(spacecraft.id, metadata?.active)} Horizons keeps predicting paths for silent spacecraft, so having a position does not mean it is still operating.</p>}/>
    <MissionSummary url={`${API}/far/spacecraft/${spacecraft.id}/mission-summary`}/>
    {site && <section aria-labelledby="surface-site-heading">
      <h2 id="surface-site-heading" className="section-label details-label surface-heading">
        <SurfaceIcon kind={site.kind} size={14}/> {surfaceLabel(site.kind)} on {site.planet}
      </h2>
      <dl className="metric-grid">
        <div className="metric"><dt>Latitude</dt><dd>{formatLatitude(site.latitude_deg)}</dd><dd>North or south of {site.planet}’s equator.</dd></div>
        <div className="metric"><dt>Longitude</dt><dd>{formatLongitude(site.longitude_deg)}</dd><dd>East or west of {site.planet}’s prime meridian.</dd></div>
        <div className="metric"><dt>Height</dt><dd>{`${site.altitude_km.toFixed(1)} km`}</dd><dd>Above or below {site.planet}’s mean radius.</dd></div>
      </dl>
    </section>}
    {orbit && <section aria-labelledby="planet-orbit-heading">
      <h2 id="planet-orbit-heading" className="section-label details-label">Orbit around {orbit.planet}</h2>
      {orbit.tags.includes('AO') && <p className="orbit-type-line"><span className="orbit-tag">AO</span> <b>Areostationary.</b> One orbit per Mars day over Mars’ equator, so it hangs over one spot.</p>}
      <dl className="metric-grid">
        <div className="metric"><dt>Period</dt><dd>{orbit.period_seconds ? `${(orbit.period_seconds / 3600).toFixed(2)} h` : 'Unbound'}</dd><dd>Time for one orbit around {orbit.planet}.</dd></div>
        <div className="metric"><dt>Eccentricity</dt><dd>{orbit.eccentricity.toFixed(4)}</dd><dd>How elongated the orbit is.</dd></div>
        <div className="metric"><dt>Semi-major axis</dt><dd>{orbit.semi_major_axis_km ? formatDistance(orbit.semi_major_axis_km) : '—'}</dd><dd>Average distance from {orbit.planet}’s centre.</dd></div>
        <div className="metric"><dt>Inclination</dt><dd>{orbit.inclination_deg != null ? `${orbit.inclination_deg.toFixed(2)}°` : '—'}</dd><dd>Tilt relative to {orbit.planet}’s equator.</dd></div>
      </dl>
    </section>}
    <section aria-labelledby="deep-details-heading">
      <h2 id="deep-details-heading" className="section-label details-label">Calculated from Horizons</h2>
      <dl className="metric-grid">
        <div className="metric"><dt>Speed around the Sun</dt><dd>{live?.heliocentricSpeed != null ? `${live.heliocentricSpeed.toFixed(2)} km/s` : '—'}</dd><dd>Heliocentric speed.</dd></div>
        <div className="metric"><dt>Speed from Earth</dt><dd>{live?.relativeSpeed != null ? `${live.relativeSpeed.toFixed(2)} km/s` : '—'}</dd><dd>Speed relative to Earth.</dd></div>
      </dl>
    </section>
    <SignalDelaySection name={spacecraft.name} seconds={live?.lightSeconds ?? null} time={time}/>
    <section className="about-card">
      <h3><Orbit size={14}/> Sun-centred view</h3>
      <p>The camera follows a frame fixed to the stars and centred on the Sun, so far-away paths are not smeared by Earth’s rotation. Distances are real; markers are drawn at a fixed size so they stay visible.</p>
      <p className="metadata-credit"><a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons ephemeris</a>
        {fetchedAt && <> · fetched <LocalTime value={fetchedAt}/></>}</p>
    </section>
  </>
}
