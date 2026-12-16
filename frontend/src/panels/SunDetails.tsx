import { useEffect, useState } from 'react'
import { ChevronRight, ExternalLink, Sun } from 'lucide-react'
import { formatAu, interpolateHelio } from '../deepSpace'
import { formatNumber } from '../format'
import { formatDistance, type FarTarget } from '../lagrange'
import { formatSignalDelay, signalSeconds } from '../SignalDelay'
import { useWikipediaSummary } from '../far/wikipedia'
import type { DeepSpaceData } from '../far/useDeepSpaceData'

/**
 * NASA Solar Dynamics Observatory "latest" images, refreshed by NASA every ~15 minutes
 * (https://sdo.gsfc.nasa.gov/data/). Each view is one instrument channel.
 */
const SDO_VIEWS = [
  { key: 'HMIIC', label: 'Visible', caption: 'Visible light (HMI): the surface, with sunspots.' },
  { key: '0171', label: 'Corona', caption: 'Extreme ultraviolet, 171 Å (AIA): magnetic loops in the corona at about 600,000 °C.' },
  { key: '0304', label: 'Chromosphere', caption: 'Extreme ultraviolet, 304 Å (AIA): the chromosphere and prominences at about 50,000 °C.' },
  { key: '0193', label: 'Hot corona', caption: 'Extreme ultraviolet, 193 Å (AIA): the hotter corona at over 1 million °C, with dark coronal holes.' },
] as const
type SdoView = typeof SDO_VIEWS[number]['key']

const sdoImage = (view: SdoView, size: 512 | 1024 | 2048, bucket: number) =>
  `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_${size}_${view}.jpg?t=${bucket}`

/** Changes every 15 minutes, so the latest image is fetched again rather than served from the browser cache. */
function useQuarterHour() {
  const [bucket, setBucket] = useState(() => Math.floor(Date.now() / 900_000))
  useEffect(() => {
    const timer = window.setInterval(() => setBucket(Math.floor(Date.now() / 900_000)), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return bucket
}

/** Spacecraft that study the Sun: far probes by Horizons ID, and L1 monitors in the Sun–Earth view. */
const SOLAR_DEEP = [-96, -144, -234]
const SOLAR_L1 = [
  { id: -21, name: 'SOHO', note: 'ESA/NASA solar observatory since 1995' },
  { id: -92, name: 'ACE', note: 'Measures the solar wind before it reaches Earth' },
  { id: -8, name: 'Wind', note: 'Solar wind and magnetic fields' },
  { id: -78, name: 'DSCOVR', note: 'Space-weather warnings for NOAA' },
  { id: -43, name: 'IMAP', note: 'Maps the edge of the heliosphere' },
  { id: -231, name: 'SWFO-L1', note: 'NOAA’s new space-weather monitor' },
]
const DEEP_NOTES: Record<number, string> = {
  [-96]: 'Flies through the corona, closer to the Sun than any craft before',
  [-144]: 'ESA/NASA, the first close views of the Sun’s poles',
  [-234]: 'Views the Sun from beside Earth’s orbit',
}

/** Facts from NASA's Sun Fact Sheet (https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html). */
const SUN_FACTS = {
  diameterKm: 1_391_400,
  massKg: '1.989 × 10³⁰ kg',
  gravity: 274,
  rotationDays: 25.4,
  tiltDeg: 7.25,
  surfaceC: 5_500,
  coreC: 15_700_000,
  ageYears: '4.6 billion years',
}

/** The Sun in the Planets tab: a live NASA SDO image, facts, its distance now and the spacecraft studying it. */
export function SunDetails({ deep, simulationTime, onSelectSpacecraft, onFarTarget }: {
  deep: DeepSpaceData
  simulationTime: Date
  onSelectSpacecraft: (id: number) => void
  onFarTarget: (target: FarTarget) => void
}) {
  const [view, setView] = useState<SdoView>('HMIIC')
  const [broken, setBroken] = useState<string | null>(null)
  const bucket = useQuarterHour()
  const current = SDO_VIEWS.find((item) => item.key === view) ?? SDO_VIEWS[0]
  const src = sdoImage(view, 1024, bucket)
  const { result } = useWikipediaSummary('Sun', 420)

  const earthSeries = deep.deepPlanets.earth?.series
  const earth = earthSeries ? interpolateHelio(earthSeries, simulationTime.getTime()) : null
  const loaded = Object.keys(deep.deepPlanets).length > 0
  const distance = earth ? Math.hypot(earth[0], earth[1], earth[2]) : null
  // The image is always "now"; say so when the clock is set far from now.
  const simulated = Math.abs(simulationTime.getTime() - Date.now()) > 3_600_000
  const probes = (deep.deepList?.spacecraft ?? []).filter((item) => SOLAR_DEEP.includes(item.id))
    .sort((a, b) => SOLAR_DEEP.indexOf(a.id) - SOLAR_DEEP.indexOf(b.id))

  return <>
    <section className="about-card planet-summary">
      <figure className="planet-photo sun-photo">
        {broken === src ? <p className="data-empty">The latest SDO image could not be loaded. Try again in a few minutes.</p>
          : <a href={sdoImage(view, 2048, bucket)} target="_blank" rel="noreferrer" title="Open the full-size image">
            <img src={src} alt={`The Sun right now, from NASA's Solar Dynamics Observatory. ${current.caption}`} onError={() => setBroken(src)}/>
          </a>}
      </figure>
      <div className="sun-views" role="group" aria-label="SDO image">
        {SDO_VIEWS.map((item) => <button key={item.key} type="button" className="filter" aria-pressed={view === item.key}
          onClick={() => setView(item.key)}>{item.label}</button>)}
      </div>
      <p className="sun-caption">{current.caption} {simulated ? 'Shown as it is now, not at the simulated time.' : ''}</p>
      <h3><Sun size={14}/> Sun</h3>
      <p>The star at the centre of the Solar System. It holds 99.8% of the Solar System’s mass, and its light takes about eight minutes to reach Earth.</p>
      {result && <p className="planet-wiki">{result.summary}</p>}
      <div className="metadata-credit">
        Live image: <a href="https://sdo.gsfc.nasa.gov/data/" target="_blank" rel="noreferrer">NASA/SDO and the AIA and HMI science teams</a>, updated about every 15 minutes
        {result && <> · Text from <a href={result.url} target="_blank" rel="noreferrer">Wikipedia</a> (
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>)</>}
      </div>
    </section>
    <section aria-labelledby="sun-live-heading">
      <h3 id="sun-live-heading" className="section-label details-label">Now, from JPL Horizons</h3>
      {deep.deepDataError ? <p className="error-message">{deep.deepDataError}</p>
        : !loaded ? <p className="data-empty">Loading Earth’s position…</p>
        : distance == null ? <p className="data-empty">This time is outside the loaded Horizons window.</p>
        : <dl className="metric-grid">
          <div className="metric"><dt>From Earth</dt><dd>{formatAu(distance)}</dd><dd>{formatDistance(distance)} between the centres.</dd></div>
          <div className="metric"><dt>Light time</dt><dd>{formatSignalDelay(signalSeconds(distance))}</dd><dd>How old the sunlight reaching Earth is.</dd></div>
        </dl>}
    </section>
    <section aria-labelledby="sun-facts-heading">
      <h3 id="sun-facts-heading" className="section-label details-label">Facts</h3>
      <dl className="metric-grid">
        <div className="metric"><dt>Diameter</dt><dd>{formatNumber(SUN_FACTS.diameterKm)} km</dd><dd>About 109 Earths across.</dd></div>
        <div className="metric"><dt>Mass</dt><dd>{SUN_FACTS.massKg}</dd><dd>About 333,000 Earths.</dd></div>
        <div className="metric"><dt>Gravity</dt><dd>{SUN_FACTS.gravity} m/s²</dd><dd>At the visible surface, 28 times Earth’s.</dd></div>
        <div className="metric"><dt>Rotation</dt><dd>{SUN_FACTS.rotationDays} days</dd><dd>At the equator; near the poles it takes about 35 days.</dd></div>
        <div className="metric"><dt>Surface</dt><dd>{formatNumber(SUN_FACTS.surfaceC)} °C</dd><dd>The visible surface (photosphere).</dd></div>
        <div className="metric"><dt>Core</dt><dd>{formatNumber(SUN_FACTS.coreC / 1e6, 1)} million °C</dd><dd>Where hydrogen fuses into helium.</dd></div>
        <div className="metric"><dt>Axial tilt</dt><dd>{SUN_FACTS.tiltDeg}°</dd><dd>To the plane of Earth’s orbit.</dd></div>
        <div className="metric"><dt>Age</dt><dd>{SUN_FACTS.ageYears}</dd><dd>About halfway through its life.</dd></div>
      </dl>
      <p className="metadata-credit"><a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html" target="_blank" rel="noreferrer">NASA Sun Fact Sheet<ExternalLink size={12} aria-hidden="true"/></a></p>
    </section>
    <section aria-labelledby="sun-spacecraft-heading">
      <h3 id="sun-spacecraft-heading" className="section-label details-label">Spacecraft studying the Sun</h3>
      <ul className="planet-spacecraft">
        {probes.map((item) => <li key={item.id}><button type="button" onClick={() => onSelectSpacecraft(item.id)}>
          <span><strong>{item.name}</strong><small>{DEEP_NOTES[item.id]}</small></span>
          <ChevronRight size={15} aria-hidden="true"/>
        </button></li>)}
        {SOLAR_L1.map((item) => <li key={item.id}><button type="button" onClick={() => onFarTarget({ kind: 'spacecraft', id: item.id })}>
          <span><strong>{item.name}</strong><small>At Sun–Earth L1 · {item.note}</small></span>
          <ChevronRight size={15} aria-hidden="true"/>
        </button></li>)}
      </ul>
      <p className="metadata-credit">SDO itself circles Earth in a geosynchronous orbit: search the catalogue for NORAD 36395.</p>
    </section>
  </>
}
