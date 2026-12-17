import { formatNumber } from '../format'
import { ChevronRight } from 'lucide-react'
import { formatAu, interpolateHelio, interpolateVelocity, type DeepSpacecraft } from '../deepSpace'
import { formatSignalDelay } from '../SignalDelay'
import { SurfaceIcon, surfaceLabel } from '../far/SurfaceIcons'
import { deepLive } from '../far/farLive'
import { formatDistance, type FarTarget } from '../lagrange'
import { MAIN_BODIES, PLANET_BODIES, moonsOf, planetName } from '../far/planetBodies'
import { PLANET_FACTS, formatMass, formatRotation, formatYear } from '../far/planetFacts'
import type { DeepSpaceData } from '../far/useDeepSpaceData'
import { SurfaceSites } from './SurfaceSites'
import { PlanetIntro } from './PlanetIntro'
import { SunDetails } from './SunDetails'

/** Pick a planet to fly to it and see its facts, live distances and the spacecraft orbiting it. */
export function PlanetsTab({ farTarget, onFarTarget, onSelectSpacecraft, deep, simulationTime }: {
  farTarget: FarTarget | null
  onFarTarget: (target: FarTarget) => void
  onSelectSpacecraft: (id: number) => void
  deep: DeepSpaceData
  simulationTime: Date
}) {
  const selected = farTarget?.kind === 'planet' ? farTarget.planet : null
  // A moon's planet stays highlighted, and its moons are listed under the planets.
  const system = selected ? PLANET_BODIES[selected]?.parent ?? selected : null
  const moons = system ? moonsOf(system) : []
  return <>
    <h2 className="tab-heading">Planets</h2>
    <p className="tab-description">Pick the Sun, a planet or a moon to fly to it and see its facts and the spacecraft there.</p>
    <div className="planet-list" role="group" aria-label="Planets">
      {MAIN_BODIES.map((key) => <button key={key} type="button" className="filter" aria-pressed={system === key}
        onClick={() => onFarTarget({ kind: 'planet', planet: key })}>{planetName(key)}</button>)}
    </div>
    {system && moons.length > 0 && <div className="planet-moons">
      <span className="section-label">Moons of {planetName(system)}</span>
      <div className="planet-list" role="group" aria-label={`Moons of ${planetName(system)}`}>
        {moons.map((key) => <button key={key} type="button" className="filter" aria-pressed={selected === key}
          onClick={() => onFarTarget({ kind: 'planet', planet: key })}>{planetName(key)}</button>)}
      </div>
    </div>}
    {selected ? <BodyDetails planet={selected} deep={deep} simulationTime={simulationTime} onSelectSpacecraft={onSelectSpacecraft} onFarTarget={onFarTarget}/>
      : <p className="data-empty">No planet selected.</p>}
  </>
}

/** Facts, live distances and spacecraft for the Sun, a planet or a moon; also shown in the Selected object tab. */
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
  // The Moon orbits Earth; the moons of Jupiter and Saturn orbit their planet.
  const parent = planet === 'moon' ? 'earth' : PLANET_BODIES[planet]?.parent ?? null
  const isMoon = parent !== null
  const title = planetName(planet)
  // In sentences: "orbiting the Moon", "orbiting Mars".
  const name = planet === 'moon' ? 'the Moon' : title
  const series = deep.deepPlanets[planet]?.series
  const time = simulationTime.getTime()
  const live = deepLive(series, deep.deepPlanets.earth?.series, time)
  // For a moon of Jupiter or Saturn: its distance from and speed around its planet, from the fine planet-centred samples.
  const local = parent && parent !== 'earth' ? deep.moonsLocal?.[planet]?.series : undefined
  const localAt = local && interpolateHelio(local, time)
  const localSpeed = local && interpolateVelocity(local, time)
  const loaded = Object.keys(deep.deepPlanets).length > 0
  const moonPending = parent && parent !== 'earth' && !series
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
    <section aria-labelledby="planet-live-heading">
      <h3 id="planet-live-heading" className="section-label details-label">Now, from JPL Horizons</h3>
      {deep.deepDataError ? <p className="error-message">{deep.deepDataError}</p>
        : !loaded || moonPending ? <p className="data-empty">Loading {isMoon ? 'moon' : 'planet'} positions…</p>
        : !live ? <p className="data-empty">This time is outside the loaded Horizons window.</p>
        : <dl className="metric-grid">
          <div className="metric"><dt>From Sun</dt><dd>{formatAu(live.fromSun)}</dd><dd>{formatDistance(live.fromSun)} from the Sun’s centre.</dd></div>
          <div className="metric"><dt>From Earth</dt><dd>{formatAu(live.fromEarth)}</dd><dd>{formatDistance(live.fromEarth)} from Earth’s centre.</dd></div>
          <div className="metric"><dt>Signal delay</dt><dd>{formatSignalDelay(live.lightSeconds)}</dd><dd>One way at light speed; {formatSignalDelay(2 * live.lightSeconds)} round trip to craft here.</dd></div>
          {localAt && parent
            ? <div className="metric"><dt>From {planetName(parent)}</dt><dd>{formatDistance(Math.hypot(localAt[0], localAt[1], localAt[2]))}</dd><dd>From {planetName(parent)}’s centre{localSpeed ? `, moving at ${Math.hypot(localSpeed[0], localSpeed[1], localSpeed[2]).toFixed(1)} km/s around it` : ''}.</dd></div>
            : <div className="metric"><dt>Orbital speed</dt><dd>{live.heliocentricSpeed != null ? `${live.heliocentricSpeed.toFixed(1)} km/s` : '—'}</dd><dd>Speed around the Sun.</dd></div>}
        </dl>}
    </section>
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
        <div className="metric"><dt>Axial tilt</dt><dd>{facts.tiltDeg}°</dd><dd>{isMoon ? 'To its own orbit.' : 'Over 90° means it spins backwards.'}</dd></div>
        {!isMoon && <div className="metric"><dt>Known moons</dt><dd>{facts.moons}</dd><dd>Confirmed, as of 2025.</dd></div>}
        <div className="metric"><dt>Mean temperature</dt><dd>{facts.meanTempC} °C</dd><dd>At the surface or cloud tops.</dd></div>
      </dl>
      <p className="metadata-credit"><a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/" target="_blank" rel="noreferrer">NASA Planetary Fact Sheet</a></p>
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
