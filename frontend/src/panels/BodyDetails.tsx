import { formatNumber, formatSpeed } from '../format'
import { interpolateHelio, interpolateVelocity } from '../deepSpace'
import { formatSignalDelay } from '../SignalDelay'
import { deepLive } from '../far/farLive'
import type { FarTarget } from '../lagrange'
import { dwarfSystem, PLANET_BODIES, planetName } from '../far/planetBodies'
import { PLANET_FACTS, formatMass, formatRotation, formatYear } from '../far/planetFacts'
import type { DeepSpaceData } from '../far/useDeepSpaceData'
import { SurfaceSites } from './SurfaceSites'
import { PlanetIntro } from './PlanetIntro'
import { SunDetails } from './SunDetails'
import { SpacecraftRows } from './SpacecraftRows'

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
  // The Moon orbits Earth; every other moon here orbits the planet it is listed under.
  const parent = planet === 'moon' ? 'earth' : PLANET_BODIES[planet]?.parent ?? null
  const isMoon = parent !== null
  const title = planetName(planet)
  // In sentences: "orbiting the Moon", "orbiting Mars".
  const name = planet === 'moon' ? 'the Moon' : title
  const series = deep.deepPlanets[planet]?.series
  const time = simulationTime.getTime()
  const live = deepLive(series, deep.deepPlanets.earth?.series, time)
  // For any moon but ours: its distance from and speed around its planet, from the fine planet-centred samples.
  const local = parent && parent !== 'earth' ? deep.moonsLocal?.[planet]?.series : undefined
  const localAt = local && interpolateHelio(local, time)
  const localSpeed = local && interpolateVelocity(local, time)
  const loaded = Object.keys(deep.deepPlanets).length > 0
  // These load on their own, after the planets.
  const bodyPending = ((parent && parent !== 'earth') || dwarfSystem(planet)) && !series
  // Ceres, Makemake and Eris aren't on NASA's fact sheet.
  const marsMoon = parent === 'mars'
  const jplFacts = dwarfSystem(planet) !== null && dwarfSystem(planet) !== 'pluto'
  const atPlanet = (deep.deepList?.spacecraft ?? []).filter((item) => item.classification === `planet-orbiter:${planet}`)
    .sort((a, b) => a.name.localeCompare(b.name))
  const spacecraft = atPlanet.filter((item) => !item.surface)
  const surface = atPlanet.filter((item) => item.surface)

  return <>
    <PlanetIntro planet={planet} title={title} summary={facts.summary}/>
    <section aria-label="Facts">
      <dl className="metric-grid">
        <div className="metric"><dt>Diameter</dt><dd>{formatNumber(facts.diameterKm, facts.diameterKm < 100 ? 1 : 0)} km</dd></div>
        <div className="metric"><dt>Mass</dt><dd>{formatMass(facts.mass)}</dd></div>
        <div className="metric"><dt>Gravity</dt><dd>{facts.gravity} m/s²</dd></div>
        <div className="metric"><dt>Day</dt><dd>{formatRotation(facts.rotationHours)}</dd></div>
        {isMoon
          ? <div className="metric"><dt>Orbit</dt><dd>{facts.yearDays} days</dd></div>
          : <div className="metric"><dt>Year</dt><dd>{formatYear(facts.yearDays)}</dd></div>}
        <div className="metric"><dt>Axial tilt</dt><dd>{facts.tiltDeg === null ? 'Unknown' : `${facts.tiltDeg}°`}</dd></div>
        {!isMoon && <div className="metric"><dt>Known moons</dt><dd>{facts.moons}</dd></div>}
        <div className="metric"><dt>Mean temperature</dt><dd>{formatNumber(facts.meanTempC)} °C</dd></div>
      </dl>
      <p className="metadata-credit">{marsMoon
        ? <a href="https://ssd.jpl.nasa.gov/sats/phys_par/" target="_blank" rel="noreferrer">JPL satellite physical parameters</a>
        : jplFacts
        ? <a href="https://ssd.jpl.nasa.gov/planets/phys_par.html" target="_blank" rel="noreferrer">JPL planetary physical parameters</a>
        : <a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/" target="_blank" rel="noreferrer">NASA Planetary Fact Sheet</a>}</p>
    </section>
    <section aria-label="Now, from JPL Horizons">
      {deep.deepDataError ? <p className="error-message">{deep.deepDataError}</p>
        : !loaded || bodyPending ? <p className="data-empty">Loading {isMoon ? 'moon' : 'planet'} positions…</p>
        : !live ? <p className="data-empty">This time is outside the loaded Horizons window.</p>
        : <dl className="metric-grid">
          {/* Distance from Earth, signal delay and distance from the Sun (or its planet) are in the header above. */}
          {localAt && parent && localSpeed
            ? <div className="metric"><dt>Speed around {planetName(parent)}</dt><dd>{formatSpeed(Math.hypot(localSpeed[0], localSpeed[1], localSpeed[2]))}</dd></div>
            : planet === 'moon'
              ? <div className="metric"><dt>Speed around Earth</dt><dd>{live.relativeSpeed != null ? formatSpeed(live.relativeSpeed) : '—'}</dd></div>
              : <div className="metric"><dt>Orbital speed</dt><dd>{live.heliocentricSpeed != null ? formatSpeed(live.heliocentricSpeed) : '—'}</dd></div>}
          <div className="metric"><dt>Round-trip signal</dt><dd>{formatSignalDelay(2 * live.lightSeconds)}</dd></div>
        </dl>}
    </section>
    <section aria-labelledby="planet-spacecraft-heading">
      <h2 id="planet-spacecraft-heading" className="section-label details-label">Spacecraft at {name} <span>{deep.deepList ? spacecraft.length : ''}</span></h2>
      {deep.deepListError ? <p className="error-message">{deep.deepListError}</p>
        : !deep.deepList ? <p className="data-empty">Loading spacecraft…</p>
        : spacecraft.length === 0 ? <p className="data-empty">No tracked spacecraft are orbiting {name} right now.</p>
        : <SpacecraftRows items={spacecraft} onSelect={onSelectSpacecraft}/>}
    </section>
    <SurfaceSites body={planet} name={name} tracked={surface} onSelect={onFarTarget}/>
  </>
}
