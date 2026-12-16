import { formatNumber } from '../format'
import { isDeepTarget, isLagrangeTarget, type FarTarget } from '../lagrange'
import { DeepSpaceHeader } from '../DeepSpaceDetails'
import { LagrangeHeader } from '../LagrangeDetails'
import { SatelliteShare } from '../SatelliteShare'
import { satelliteDisplayName } from '../satelliteSearch'
import type { FarSelection } from '../far/useFarView'
import { bodyKind, planetName } from '../far/planetBodies'
import { surfaceLabel } from '../far/SurfaceIcons'
import type { SelectedSatellite } from './DetailsPanel'

/** The pinned name, key measurements and share button for the selected satellite, far spacecraft or far view. */
export function ObjectHeader({ selection, farTarget, far, currentTime }: {
  selection: SelectedSatellite
  farTarget: FarTarget | null
  far: FarSelection
  currentTime: () => Date
}) {
  const { selectedId, dataSource, selectedName, selectedSatellite, selectedPosition } = selection
  const { deepSpacecraft, deepLiveValues, farSpacecraft, farLive, deepViewTitle, lagrangeViewTitle, surfaceSite } = far
  const orbitalElements = selectedPosition ?? selectedSatellite
  const orbitalParameters = selectedPosition?.orbital_parameters
  const farShare = (name: string) => farTarget && <SatelliteShare key={JSON.stringify(farTarget)} name={name}
    satelliteId={selectedId} source={dataSource} currentTime={currentTime} far={farTarget}/>

  return <>
    {isDeepTarget(farTarget) && (deepSpacecraft
      ? <DeepSpaceHeader spacecraft={deepSpacecraft} live={deepLiveValues} share={farShare(deepSpacecraft.name)}/>
      : <div className="object-title"><div>
        <h1>{deepViewTitle}</h1>
        <div className="object-sub">{surfaceSite ? <>{surfaceLabel(surfaceSite.kind)} on {planetName(surfaceSite.body)} <i>·</i> landed {surfaceSite.landed}</>
          : farTarget.kind === 'planet' ? bodyKind(farTarget.planet) : 'Sun-centred view'}</div>
      </div>{(farTarget.kind === 'preset' || farTarget.kind === 'planet' || surfaceSite) && farShare(deepViewTitle)}</div>)}
    {isLagrangeTarget(farTarget) && (farSpacecraft
      ? <LagrangeHeader spacecraft={farSpacecraft} live={farLive} share={farShare(farSpacecraft.name)}/>
      : <div className="object-title"><div>
        <h1>{lagrangeViewTitle}</h1>
        <div className="object-sub">Lagrange {farTarget.kind === 'point' && farTarget.point !== 'both' ? 'point' : 'points'} <i>·</i> Sun–Earth rotating view</div>
      </div>{farTarget.kind === 'point' && farShare(lagrangeViewTitle)}</div>)}
    {!farTarget && <>
      <div className="object-title">
        <div>
          <h1>{selectedName}</h1>
          <div className="object-sub">NORAD {selectedId} <i>·</i> {orbitalElements?.category ?? 'Satellite'}
            {orbitalElements?.is_demo && <> <i>·</i> Sample TLE</>}
            {orbitalElements?.tle_stale && <> <i>·</i> Stale TLE</>}
            {orbitalElements && !orbitalElements.tle_stale && orbitalElements.tle_age_hours > 24 && <> <i>·</i> Aging TLE</>}
          </div>
        </div>
        {selectedSatellite && <SatelliteShare key={selectedId} name={satelliteDisplayName(selectedSatellite)}
          satelliteId={selectedId} source={dataSource} currentTime={currentTime}/>}
      </div>
      <dl className="object-measurements">
        <div><dt>Altitude</dt><dd>{selectedPosition ? `${formatNumber(selectedPosition.altitude_km, 1)} km` : '—'}</dd></div>
        <div><dt>Speed</dt><dd>{selectedPosition ? `${selectedPosition.velocity_km_s.toFixed(2)} km/s` : '—'}</dd></div>
        <div><dt>Orbit period</dt><dd>{orbitalParameters ? `${formatNumber(orbitalParameters.orbital_period_minutes, 1)} min` : '—'}</dd></div>
      </dl>
    </>}
  </>
}
