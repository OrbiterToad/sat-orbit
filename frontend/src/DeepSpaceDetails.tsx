import { useEffect, useState } from 'react'
import { Database, LocateFixed, Orbit } from 'lucide-react'
import {
  AU_KM, LIGHT_KM_S, deepGroupLabel, formatAu, formatLightTime, interpolateHelio, interpolateVelocity,
  type DeepSpacecraft, type HelioSeries,
} from './deepSpace'
import { formatDistance } from './lagrange'

const API = import.meta.env.VITE_API_BASE_URL || '/api'

type PlanetOrbit = {
  planet: string; semi_major_axis_km: number | null; eccentricity: number; inclination_deg: number | null
  period_seconds: number | null; bound: boolean; tags: string[]
}
type Detail = {
  metrics: { planet_orbit: PlanetOrbit | null }
  discos: { available: boolean; metadata: { mission: string | null; object_class: string | null; mass_kg: number | null; launch_epoch: string | null; operators: string[]; active: boolean | null } | null } | null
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

const formatBoth = (km: number) => km >= 0.05 * AU_KM ? `${formatAu(km)} · ${formatDistance(km)}` : formatDistance(km)
const formatUtc = (value: string) => `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value))} UTC`

export function DeepSpaceHeader({ spacecraft, live }: { spacecraft: DeepSpacecraft; live: DeepLive }) {
  return <>
    <div className="object-title"><div>
      <h1>{spacecraft.name}</h1>
      <div className="object-sub">Horizons {spacecraft.id} <i>·</i> {deepGroupLabel(spacecraft.classification)}
        {spacecraft.cospar_id && <> <i>·</i> {spacecraft.cospar_id}</>}</div>
    </div></div>
    <dl className="object-measurements">
      <div><dt>From Sun</dt><dd>{live ? formatAu(live.fromSun) : '—'}</dd></div>
      <div><dt>From Earth</dt><dd>{live ? formatAu(live.fromEarth) : '—'}</dd></div>
      <div><dt>Light time</dt><dd>{live ? formatLightTime(live.lightSeconds).replace('light-', '') : '—'}</dd></div>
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
  const unavailable = 'Not supplied by ESA'
  return <>
    <div className="position-card">
      <div className="card-head"><span><LocateFixed size={14}/> Ephemeris position</span><span className="live-text">Horizons</span></div>
      <p className="status-message" role="status">{message || (live ? '' : 'Loading Horizons ephemeris…')}</p>
      <div className="coords-grid">
        <div><small>From Sun</small><strong>{live ? formatAu(live.fromSun) : '—'}</strong></div>
        <div><small>Light time</small><strong>{live ? formatLightTime(live.lightSeconds) : '—'}</strong></div>
      </div>
    </div>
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
    <section className="tle-card data-card">
      <div className="tle-heading"><span><Database size={13}/> Mission and spacecraft</span><span className="data-source-tag">ESA DISCOS</span></div>
      {metadata ? <div className="metadata-grid">
        <div><small>Mission</small><b>{metadata.mission || unavailable}</b></div>
        <div><small>Object type</small><b>{metadata.object_class || unavailable}</b></div>
        <div><small>Mass</small><b>{metadata.mass_kg != null ? `${metadata.mass_kg.toLocaleString()} kg` : unavailable}</b></div>
        <div><small>Active</small><b>{metadata.active == null ? 'Unknown' : metadata.active ? 'Yes' : 'No'}</b></div>
        {metadata.launch_epoch && <div><small>Launch</small><b>{new Date(metadata.launch_epoch).toISOString().slice(0, 10)}</b></div>}
        {metadata.operators.length > 0 && <div className="metadata-wide"><small>Operator</small><b>{metadata.operators.join(' · ')}</b></div>}
      </div> : <p className="status-message" role="status">{detailError || detail?.discos_message ||
        (detail?.discos && !detail.discos.available ? 'No ESA metadata record matches this COSPAR ID.' : detail ? '' : 'Loading ESA metadata…')}</p>}
      <p className="lagrange-note">Active status: {metadata?.active == null ? 'unknown' : metadata.active ? 'active' : 'inactive'}. Horizons keeps predicting paths for silent spacecraft, so having a position does not mean it is still operating.</p>
    </section>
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
