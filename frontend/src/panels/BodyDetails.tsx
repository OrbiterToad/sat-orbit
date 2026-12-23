import { formatNumber } from '../format'
import { ChevronRight } from 'lucide-react'
import { interpolateHelio, interpolateVelocity, type DeepSpacecraft } from '../deepSpace'
import { formatSignalDelay } from '../SignalDelay'
import { SurfaceIcon, surfaceLabel } from '../far/SurfaceIcons'
import { deepLive } from '../far/farLive'
import type { FarTarget } from '../lagrange'
import { dwarfSystem, PLANET_BODIES, planetName } from '../far/planetBodies'
import { PLANET_FACTS, formatMass, formatRotation, formatYear } from '../far/planetFacts'
import type { DeepSpaceData } from '../far/useDeepSpaceData'
import { SurfaceSites } from './SurfaceSites'
import { PlanetIntro } from './PlanetIntro'
import { SunDetails } from './SunDetails'

/** Facts, live distances and spacecraft for the Sun, a planet or a moon; shown in the Selected object tab. */
export function BodyDetails({ planet, ...props }: {
  planet: string
  onFarTarget: (target: FarTarget) => void
  deep: DeepSpaceData
  simulationTime: Date
  onSelectSpacecraft: (id: number) => void
}) {
  return planet === 'sun' ? <SunDetails {...props}/> : <PlanetDetails planet={planet} {...props}/>
}

function PlanetDetails({ planet, deep, simulationTime, onSelectSpacecraft, onFarTarget }: {
  planet: string
  onFarTarget: (target: FarTarget) => void
  deep: DeepSpaceData
  simulationTime: Date
  onSelectSpacecraft: (id: number) => void
}) {
  const facts = PLANET_FACTS[planet]
  // The Moon orbits Earth; the moons of Jupiter, Saturn and Pluto orbit their planet.
  const parent = planet === 'moon' ? 'earth' : PLANET_BODIES[planet]?.parent ?? null
  const isMoon = parent !== null
  const title = planetName(planet)
  // In sentences: "orbiting the Moon", "orbiting Mars".
  const name = planet === 'moon' ? 'the Moon' : title
  const series = deep.deepPlanets[planet]?.series
  const time = simulationTime.getTime()
  const live = deepLive(series, deep.deepPlanets.earth?.series, time)
  // For a moon of Jupiter, Saturn or Pluto: its distance from and speed around its planet, from the fine planet-centred samples.
  const local = parent && parent !== 'earth' ? deep.moonsLocal?.[planet]?.series : undefined
  const localAt = local && interpolateHelio(local, time)
  const localSpeed = local && interpolateVelocity(local, time)
  const loaded = Object.keys(deep.deepPlanets).length > 0
  // These load on their own, after the planets.
  const bodyPending = ((parent && parent !== 'earth') || dwarfSystem(planet)) && !series
  // Ceres, Makemake and Eris aren't on NASA's fact sheet.
  const jplFacts = dwarfSystem(planet) !== null && dwarfSystem(planet) !== 'pluto'
  const atPlanet = (deep.deepList?.spacecraft ?? []).filter((item) => item.classification === `planet-orbiter:${planet}`)
    .sort((a, b) => a.name.localeCompare(b.name))
  const spacecraft = atPlanet.filter((item) => !item.surface)
  const surface = atPlanet.filter((item) => item.surface)
  const list = (items: DeepSpacecraft[]) => <ul className="planet-spacecraft">
    {items.map((item) => <li key={item.id}><button type="button" onClick={() => onSelectSpacecraft(item.id)}>
      {item.surface && <span className="planet-spacecraft-icon"><SurfaceIcon kind={item.surface} size={16}/></span>}
      <span><strong>{item.name}</strong><small>
        {item.surface ? `${surfaceLabel(item.surface)} · ` : ''}Horizons {item.id}{item.cospar_id ? ` · ${item.cospar_id}` : ''}
      </small></span>
      <ChevronRight size={15} aria-hidden="true"/>
    </button></li>)}
  </ul>

  return <>
    <PlanetIntro planet={planet} title={title} summary={facts.summary}/>
    <section aria-labelledby="planet-facts-heading">
      <h3 id="planet-facts-heading" className="section-label details-label">Facts</h3>
      <dl className="metric-grid">
        <div className="metric"><dt>Diameter</dt><dd>{formatNumber(facts.diameterKm)} km</dd><dd>At the equator.</dd></div>
        <div className="metric"><dt>Mass</dt><dd>{formatMass(facts.mass)}</dd><dd>Earth is 5.97 × 10²⁴ kg.</dd></div>
        <div className="metric"><dt>Gravity</dt><dd>{facts.gravity} m/s²</dd><dd>At the surface or cloud tops.</dd></div>
        <div className="metric"><dt>Day</dt><dd>{formatRotation(facts.rotationHours)}</dd><dd>One turn relative to the stars.</dd></div>
        {isMoon
          ? <div className="metric"><dt>Orbit</dt><dd>{facts.yearDays} days</dd><dd>One orbit around {planetName(parent)}, relative to the stars.</dd></div>
          : <div className="metric"><dt>Year</dt><dd>{formatYear(facts.yearDays)}</dd><dd>One orbit around the Sun.</dd></div>}
        <div className="metric"><dt>Axial tilt</dt><dd>{facts.tiltDeg === null ? 'Unknown' : `${facts.tiltDeg}°`}</dd><dd>{facts.tiltDeg === null ? 'Never measured.' : isMoon ? 'To its own orbit.' : 'Over 90° means it spins backwards.'}</dd></div>
        {!isMoon && <div className="metric"><dt>Known moons</dt><dd>{facts.moons}</dd><dd>Confirmed, as of 2025.</dd></div>}
        <div className="metric"><dt>Mean temperature</dt><dd>{facts.meanTempC} °C</dd><dd>At the surface or cloud tops.</dd></div>
      </dl>
      <p className="metadata-credit">{jplFacts
        ? <a href="https://ssd.jpl.nasa.gov/planets/phys_par.html" target="_blank" rel="noreferrer">JPL planetary physical parameters</a>
        : <a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/" target="_blank" rel="noreferrer">NASA Planetary Fact Sheet</a>}</p>
    </section>
    <section aria-labelledby="planet-live-heading">
      <h3 id="planet-live-heading" className="section-label details-label">Now, from JPL Horizons</h3>
      {deep.deepDataError ? <p className="error-message">{deep.deepDataError}</p>
        : !loaded || bodyPending ? <p className="data-empty">Loading {isMoon ? 'moon' : 'planet'} positions…</p>
        : !live ? <p className="data-empty">This time is outside the loaded Horizons window.</p>
        : <dl className="metric-grid">
          {/* Distance from Earth, signal delay and distance from the Sun (or its planet) are in the header above. */}
          {localAt && parent && localSpeed
            ? <div className="metric"><dt>Speed around {planetName(parent)}</dt><dd>{Math.hypot(localSpeed[0], localSpeed[1], localSpeed[2]).toFixed(planet === 'charon' ? 2 : 1)} km/s</dd><dd>Relative to {planetName(parent)}’s centre.</dd></div>
            : planet === 'moon'
              ? <div className="metric"><dt>Speed around Earth</dt><dd>{live.relativeSpeed != null ? `${live.relativeSpeed.toFixed(2)} km/s` : '—'}</dd><dd>Relative to Earth’s centre.</dd></div>
              : <div className="metric"><dt>Orbital speed</dt><dd>{live.heliocentricSpeed != null ? `${live.heliocentricSpeed.toFixed(1)} km/s` : '—'}</dd><dd>Speed around the Sun.</dd></div>}
          <div className="metric"><dt>Round-trip signal</dt><dd>{formatSignalDelay(2 * live.lightSeconds)}</dd><dd>There and back at light speed, to craft here.</dd></div>
        </dl>}
    </section>
    <section aria-labelledby="planet-spacecraft-heading">
      <h3 id="planet-spacecraft-heading" className="section-label details-label">Spacecraft at {name} <span>{deep.deepList ? spacecraft.length : ''}</span></h3>
      {deep.deepListError ? <p className="error-message">{deep.deepListError}</p>
        : !deep.deepList ? <p className="data-empty">Loading spacecraft…</p>
        : spacecraft.length === 0 ? <p className="data-empty">No tracked spacecraft are orbiting {name} right now.</p>
        : list(spacecraft)}
      <p className="metadata-credit">Spacecraft inside {name}’s sphere of influence, from the JPL Horizons registry.</p>
    </section>
    <SurfaceSites body={planet} name={name} onSelect={onFarTarget}/>
    {surface.length > 0 && <section aria-labelledby="planet-surface-heading">
      <h3 id="planet-surface-heading" className="section-label details-label">Rovers and landers on {name} <span>{surface.length}</span></h3>
      {list(surface)}
      <p className="metadata-credit">Their sites come from JPL Horizons. Most are no longer active.</p>
    </section>}
  </>
}
