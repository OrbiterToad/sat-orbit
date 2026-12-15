import { useEffect, useState, type ReactNode } from 'react'
import { LocateFixed, Orbit } from 'lucide-react'
import { DiscosCard, MissionSummary, type MetadataResponse } from './SpacecraftInfo'
import { missionStatusText } from './far/missionStatus'
import {
  AU_KM, LIGHT_KM_S, deepGroupLabel, formatAu, interpolateHelio, interpolateVelocity,
  type DeepSpacecraft, type HelioSeries,
} from './deepSpace'
import { formatDistance } from './lagrange'
import { SurfaceIcon, surfaceLabel } from './far/SurfaceIcons'
import { SignalDelaySection, formatSignalDelay } from './SignalDelay'

const API = import.meta.env.VITE_API_BASE_URL || '/api'

type PlanetOrbit = {
  planet: string; semi_major_axis_km: number | null; eccentricity: number; inclination_deg: number | null
  period_seconds: number | null; bound: boolean; tags: string[]
}
type SurfaceSite = {
  kind: 'rover' | 'lander'; planet: string; latitude_deg: number; longitude_deg: number; altitude_km: number; ground_speed_km_h: number
}
type Detail = {
  metrics: { planet_orbit: PlanetOrbit | null; surface?: SurfaceSite | null }
  discos: MetadataResponse | null
  discos_message: string | null
}

export type DeepLive = {
  fromSun: number; fromEarth: number; lightSeconds: number; heliocentricSpeed: number | null; relativeSpeed: number | null
} | null

export function deepLive(series: HelioSeries | undefined, earth: HelioSeries | undefined, time: number): DeepLive {
  const position = series && interpolateHelio(series, time)
  const earthPosition = earth && interpolateHelio(earth, time)
  if (!position || !earthPosition) return null
  const fromEarth = Math.hypot(position[0] - earthPosition[0], position[1] - earthPosition[1], position[2] - earthPosition[2])
  const velocity = series && interpolateVelocity(series, time)
  const earthVelocity = earth && interpolateVelocity(earth, time)
  return {
    fromSun: Math.hypot(position[0], position[1], position[2]),
    fromEarth,
    lightSeconds: fromEarth / LIGHT_KM_S,
    heliocentricSpeed: velocity ? Math.hypot(velocity[0], velocity[1], velocity[2]) : null,
    relativeSpeed: velocity && earthVelocity
      ? Math.hypot(velocity[0] - earthVelocity[0], velocity[1] - earthVelocity[1], velocity[2] - earthVelocity[2]) : null,
  }
}

const formatLatitude = (deg: number) => `${Math.abs(deg).toFixed(2)}° ${deg < 0 ? 'S' : 'N'}`
// Planetocentric east longitude (0–360°), shown as east or west of the prime meridian.
const formatLongitude = (deg: number) => deg > 180 ? `${(360 - deg).toFixed(2)}° W` : `${deg.toFixed(2)}° E`
const formatGroundSpeed = (kmh: number) => kmh < 0.05 ? '0 km/h' : kmh < 10 ? `${(kmh * 1000).toFixed(0)} m/h` : `${kmh.toFixed(1)} km/h`

const formatBoth = (km: number) => km >= 0.05 * AU_KM ? `${formatAu(km)} · ${formatDistance(km)}` : formatDistance(km)
const formatUtc = (value: string) => `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value))} UTC`

export function DeepSpaceHeader({ spacecraft, live, share }: { spacecraft: DeepSpacecraft; live: DeepLive; share?: ReactNode }) {
  return <>
    <div className="object-title"><div>
      <h1>{spacecraft.name}</h1>
      <div className="object-sub">Horizons {spacecraft.id} <i>·</i> {deepGroupLabel(spacecraft.classification, spacecraft.surface)}
        {spacecraft.cospar_id && <> <i>·</i> {spacecraft.cospar_id}</>}</div>
    </div>{share}</div>
    <dl className="object-measurements">
      <div><dt>From Sun</dt><dd>{live ? formatAu(live.fromSun) : '—'}</dd></div>
      <div><dt>From Earth</dt><dd>{live ? formatAu(live.fromEarth) : '—'}</dd></div>
      <div><dt>Signal delay</dt><dd>{live ? formatSignalDelay(live.lightSeconds) : '—'}</dd></div>
    </dl>
  </>
}

export function DeepSpaceDetails({ spacecraft, live, time, windowAt, fetchedAt, message }: {
  spacecraft: DeepSpacecraft; live: DeepLive; time: Date; windowAt: string; fetchedAt: string | null; message: string
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [detailError, setDetailError] = useState('')
  const day = time.toISOString().slice(0, 10)

  useEffect(() => {
    const controller = new AbortController()
    setDetailError('')
    fetch(`${API}/deep-space/spacecraft/${spacecraft.id}?at=${day}T12:00:00Z&window_at=${windowAt}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 503 ? 'JPL Horizons is temporarily unavailable.' : 'Spacecraft details are unavailable.')
        return await response.json() as Detail
      })
      .then((data) => { if (!controller.signal.aborted) setDetail(data) })
      .catch((error) => { if (!controller.signal.aborted) setDetailError(error instanceof Error ? error.message : 'Spacecraft details are unavailable.') })
    return () => controller.abort()
  }, [spacecraft.id, day, windowAt])

  const metadata = detail?.discos?.metadata
  const orbit = detail?.metrics.planet_orbit
  const site = detail?.metrics.surface
  return <>
    <div className="position-card">
      <div className="card-head"><span><LocateFixed size={14}/> Ephemeris position</span><span className="live-text">Horizons</span></div>
      <p className="status-message" role="status">{message || (live ? '' : 'Loading Horizons ephemeris…')}</p>
      <div className="coords-grid">
        <div><small>From Sun</small><strong>{live ? formatAu(live.fromSun) : '—'}</strong></div>
        <div><small>From Earth</small><strong>{live ? formatAu(live.fromEarth) : '—'}</strong></div>
      </div>
    </div>
    <SignalDelaySection name={spacecraft.name} seconds={live?.lightSeconds ?? null} time={time}/>
    {site && <section aria-labelledby="surface-site-heading">
      <h2 id="surface-site-heading" className="section-label details-label surface-heading">
        <SurfaceIcon kind={site.kind} size={14}/> {surfaceLabel(site.kind)} on {site.planet}
      </h2>
      <dl className="metric-grid">
        <div className="metric"><dt>Latitude</dt><dd>{formatLatitude(site.latitude_deg)}</dd><dd>North or south of {site.planet}’s equator.</dd></div>
        <div className="metric"><dt>Longitude</dt><dd>{formatLongitude(site.longitude_deg)}</dd><dd>East or west of {site.planet}’s prime meridian.</dd></div>
        <div className="metric"><dt>Ground speed</dt><dd>{formatGroundSpeed(site.ground_speed_km_h)}</dd><dd>Speed relative to {site.planet}’s surface. Horizons gives most rovers and landers a fixed site.</dd></div>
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
    <DiscosCard entry={detail?.discos} error={Boolean(detailError)}
      message={detailError || detail?.discos_message ||
        (detail?.discos && !detail.discos.available ? 'No ESA metadata record matches this COSPAR ID.' : detail ? '' : 'Loading ESA metadata…')}
      note={<p className="lagrange-note">{missionStatusText(spacecraft.id, metadata?.active)} Horizons keeps predicting paths for silent spacecraft, so having a position does not mean it is still operating.</p>}/>
    <MissionSummary url={`${API}/far/spacecraft/${spacecraft.id}/mission-summary`}/>
    <section aria-labelledby="deep-details-heading">
      <h2 id="deep-details-heading" className="section-label details-label">Calculated from Horizons</h2>
      <dl className="metric-grid">
        <div className="metric"><dt>From Sun</dt><dd>{live ? formatBoth(live.fromSun) : '—'}</dd><dd>Distance from the Sun’s centre.</dd></div>
        <div className="metric"><dt>From Earth</dt><dd>{live ? formatBoth(live.fromEarth) : '—'}</dd><dd>Distance from Earth’s centre.</dd></div>
        <div className="metric"><dt>Speed around the Sun</dt><dd>{live?.heliocentricSpeed != null ? `${live.heliocentricSpeed.toFixed(2)} km/s` : '—'}</dd><dd>Heliocentric speed.</dd></div>
        <div className="metric"><dt>Speed from Earth</dt><dd>{live?.relativeSpeed != null ? `${live.relativeSpeed.toFixed(2)} km/s` : '—'}</dd><dd>Speed relative to Earth.</dd></div>
      </dl>
    </section>
    <section className="about-card">
      <h3><Orbit size={14}/> Sun-centred view</h3>
      <p>The camera follows a frame fixed to the stars and centred on the Sun, so far-away paths are not smeared by Earth’s rotation. Distances are real; markers are drawn at a fixed size so they stay visible.</p>
      <p className="metadata-credit"><a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons ephemeris</a>
        {fetchedAt && <> · fetched {formatUtc(fetchedAt)}</>}</p>
    </section>
  </>
}
