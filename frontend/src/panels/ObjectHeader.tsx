import { formatNumber } from '../format'
import { isDeepTarget, isLagrangeTarget, type FarTarget } from '../lagrange'
import { BodyHeader, DeepSpaceHeader, LagrangeHeader, SurfaceSiteHeader } from './FarHeaders'
import { Measurements, ObjectTitle } from './HeaderParts'
import { orbitClassName } from '../far/farRowDetail'
import { SatelliteShare } from '../SatelliteShare'
import { satelliteDisplayName } from '../satelliteSearch'
import type { FarSelection } from '../far/useFarView'
import { PLANET_BODIES, bodyKind, planetName } from '../far/planetBodies'
import { deepLive, type DeepLive } from '../far/farLive'
import { interpolateHelio } from '../deepSpace'
import { LIGHT_KM_S } from '../SignalDelay'
import type { DeepSpaceData } from '../far/useDeepSpaceData'
import type { SelectedSatellite } from './DetailsPanel'

/** The pinned name, key measurements and share button for the selected satellite, far spacecraft or far view. */
export function ObjectHeader({ selection, farTarget, far, currentTime, deep, simulationTime }: {
  selection: SelectedSatellite
  deep: DeepSpaceData
  simulationTime: Date
  farTarget: FarTarget | null
  far: FarSelection
  currentTime: () => Date
}) {
  const { selectedId, dataSource, selectedName, selectedSatellite, selectedPosition } = selection
  const { deepSpacecraft, deepLiveValues, farSpacecraft, farLive, deepViewTitle, lagrangeViewTitle, surfaceSite, siteLive } = far
  const orbitalElements = selectedPosition ?? selectedSatellite
  const orbitalParameters = selectedPosition?.orbital_parameters
  const farShare = (name: string) => farTarget && <SatelliteShare key={JSON.stringify(farTarget)} name={name}
    satelliteId={selectedId} source={dataSource} currentTime={currentTime} far={farTarget}/>

  return <>
    {isDeepTarget(farTarget) && (deepSpacecraft
      ? <DeepSpaceHeader spacecraft={deepSpacecraft} live={deepLiveValues} share={farShare(deepSpacecraft.name)}/>
      : surfaceSite ? <SurfaceSiteHeader site={surfaceSite} live={siteLive} share={farShare(surfaceSite.name)}/>
      : farTarget.kind === 'planet' ? <BodyHeader planet={farTarget.planet} title={deepViewTitle} kind={bodyKind(farTarget.planet)}
        live={bodyLive(farTarget.planet, deep, simulationTime.getTime())} parentDistance={parentDistance(farTarget.planet, deep, simulationTime.getTime())}
        share={farShare(deepViewTitle)}/>
      : <div className="object-title"><div>
        <h1>{deepViewTitle}</h1>
        <div className="object-sub">Sun-centred view</div>
      </div>{farTarget.kind === 'preset' && farShare(deepViewTitle)}</div>)}
    {isLagrangeTarget(farTarget) && (farSpacecraft
      ? <LagrangeHeader spacecraft={farSpacecraft} live={farLive} share={farShare(farSpacecraft.name)}/>
      : <div className="object-title"><div>
        <h1>{lagrangeViewTitle}</h1>
        <div className="object-sub">Lagrange {farTarget.kind === 'point' && farTarget.point !== 'both' ? 'point' : 'points'} <i>·</i> Sun–Earth rotating view</div>
      </div>{farTarget.kind === 'point' && farShare(lagrangeViewTitle)}</div>)}
    {!farTarget && <>
      <ObjectTitle name={selectedName}
        where={orbitClassName(orbitalElements?.category ?? 'Satellite')} id={`NORAD ${selectedId}`}
        badges={[
          orbitalElements?.is_demo && <span key="sample" className="row-badge" title="Sample orbit data, not live">Sample</span>,
          orbitalElements?.tle_stale && <span key="stale" className="row-badge row-badge-warn" title="The orbit data is old, so the position may be off">Stale TLE</span>,
          orbitalElements && !orbitalElements.tle_stale && orbitalElements.tle_age_hours > 24 &&
            <span key="aging" className="row-badge" title="The orbit data is over a day old">Aging TLE</span>,
        ]}
        share={selectedSatellite && <SatelliteShare key={selectedId} name={satelliteDisplayName(selectedSatellite)}
          satelliteId={selectedId} source={dataSource} currentTime={currentTime}/>}/>
      <Measurements items={[
        { label: 'Altitude', value: selectedPosition ? `${formatNumber(selectedPosition.altitude_km, 1)} km` : null },
        { label: 'Speed', value: selectedPosition ? `${selectedPosition.velocity_km_s.toFixed(2)} km/s` : null },
        { label: 'Orbit period', value: orbitalParameters ? `${formatNumber(orbitalParameters.orbital_period_minutes, 1)} min` : null },
      ]}/>
    </>}
  </>
}

/** Where a body is now; the Sun's distance is Earth's distance from it. */
function bodyLive(planet: string, deep: DeepSpaceData, time: number): DeepLive {
  const earthSeries = deep.deepPlanets.earth?.series
  if (planet !== 'sun') return deepLive(deep.deepPlanets[planet]?.series, earthSeries, time)
  const earth = earthSeries && interpolateHelio(earthSeries, time)
  if (!earth) return null
  const km = Math.hypot(earth[0], earth[1], earth[2])
  return { fromSun: 0, fromEarth: km, lightSeconds: km / LIGHT_KM_S, heliocentricSpeed: null, relativeSpeed: null }
}

/** A moon of Jupiter or Saturn: its distance from its planet, from the fine planet-centred samples. */
function parentDistance(planet: string, deep: DeepSpaceData, time: number) {
  const parent = PLANET_BODIES[planet]?.parent
  const local = parent && deep.moonsLocal?.[planet]?.series
  const at = local && interpolateHelio(local, time)
  return parent && at ? { name: planetName(parent), km: Math.hypot(at[0], at[1], at[2]) } : null
}
