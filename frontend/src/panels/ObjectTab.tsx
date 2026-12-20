import { formatNumber, formatLatitude, formatLongitude } from '../format'
import { LocateFixed } from 'lucide-react'
import { API } from '../api'
import { isDeepTarget, isLagrangeTarget, type FarTarget } from '../lagrange'
import { BodyDetails, DeepSpaceDetails, LagrangeDetails, SurfaceSiteDetails } from './lazyPanels'
import { DiscosCard, MissionSummary, StatusMessage } from '../SpacecraftInfo'
import { missionCollections, orbitTagInfo, satelliteDisplayName } from '../satelliteSearch'
import type { FarSelection } from '../far/useFarView'
import type { LagrangeData } from '../far/useLagrangeData'
import type { DeepSpaceData } from '../far/useDeepSpaceData'
import type { DiscosMetadata } from '../data/useDiscosMetadata'
import type { SelectedSatellite } from './DetailsPanel'

function formatSolarTime(hours: number) {
  const minutes = Math.round(hours * 60) % 1440
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** The Selected object tab: a far spacecraft or view, or the selected Earth satellite. */
export function ObjectTab(props: {
  selection: SelectedSatellite
  farTarget: FarTarget | null
  onFarTarget: (target: FarTarget | null) => void
  far: FarSelection
  lagrange: LagrangeData
  deep: DeepSpaceData
  simulationTime: Date
  positionError: string
  discos: DiscosMetadata
  serverEpoch: number
}) {
  const { selection, farTarget, onFarTarget, far, lagrange, deep, simulationTime } = props
  const backToEarth = <button className="filter back-to-earth" onClick={() => onFarTarget(null)}>Back to {selection.selectedSatellite ? satelliteDisplayName(selection.selectedSatellite) : 'Earth'}</button>

  if (isDeepTarget(farTarget)) {
    const { deepSpacecraft, deepLiveValues, deepTrajectory, deepMessage, surfaceSite, siteLive } = far
    return <>
      {farTarget.kind === 'planet' ? <BodyDetails planet={farTarget.planet} deep={deep} simulationTime={simulationTime}
        onSelectSpacecraft={(id) => onFarTarget({ kind: 'deep', id })} onFarTarget={onFarTarget}/>
        : surfaceSite ? <SurfaceSiteDetails site={surfaceSite} live={siteLive} time={simulationTime}/> : deepSpacecraft ? <DeepSpaceDetails key={deepSpacecraft.id} spacecraft={deepSpacecraft} live={deepLiveValues} time={simulationTime}
        windowAt={new Date((deep.deepBlock + 0.5) * 120 * 86_400_000).toISOString()}
        fetchedAt={deepTrajectory?.fetchedAt ?? null} message={deepMessage}/> : <>
        <section className="about-card">
          <h3>Sun-centred view</h3>
          <p>Planets and far-away spacecraft are drawn at their real positions from JPL Horizons, around the Sun. Planets are true-size 3D globes, lit by the Sun and turning at their real rate. From far away they would be too small to see, so each shows as a dot until you fly close; use Fly to on the map to visit one.</p>
          <p>Voyager 1 is more than 170 times farther from the Sun than Earth is. Its signals take about a day to reach us.</p>
        </section>
        <StatusMessage message={deep.deepDataError}/>
      </>}
      {backToEarth}
    </>
  }

  if (isLagrangeTarget(farTarget)) {
    const { farSpacecraft, farLive, farTrajectory, farTrajectoryMessage } = far
    return <>
      {farSpacecraft ? <LagrangeDetails key={farSpacecraft.id} spacecraft={farSpacecraft} live={farLive} time={simulationTime}
        windowAt={new Date((lagrange.lagrangeBlock + 0.5) * 30 * 86_400_000).toISOString()}
        fetchedAt={farTrajectory?.fetchedAt ?? null} trajectoryError={farTrajectoryMessage}/> : <>
        <section className="about-card">
          <h3>Lagrange points</h3>
          <p>L1 and L2 lie on the Sun–Earth line about 1.5 million km from Earth: L1 towards the Sun, L2 away from it. Spacecraft there circle the point on large halo orbits and need regular station-keeping.</p>
          <p>The dashed loops are idealized halos from a three-body simulation. Their size is representative and their phase is arbitrary; they are not any spacecraft’s actual path.</p>
        </section>
        <StatusMessage message={lagrange.lagrangeDataError}/>
        {(['L1', 'L2'] as const).filter((point) => farTarget.kind === 'point' && (farTarget.point === 'both' || farTarget.point === point)).map((point) =>
          <section key={point} aria-label={`${point} spacecraft`}>
            <h2 className="section-label details-label">Spacecraft at {point}</h2>
            <div className="lagrange-buttons">{lagrange.lagrangeList?.spacecraft.filter((item) => item.classification === point).map((item) =>
              <button key={item.id} className="filter" onClick={() => onFarTarget({ kind: 'spacecraft', id: item.id })}>{item.name}</button>)}</div>
          </section>)}
      </>}
      {backToEarth}
    </>
  }

  if (farTarget) return null
  return <SatelliteObjectPanel selection={selection} positionError={props.positionError} discos={props.discos} serverEpoch={props.serverEpoch}/>
}

/** Position, ESA metadata, mission summary, orbit type and orbital details for an Earth satellite. */
function SatelliteObjectPanel({ selection, positionError, discos, serverEpoch }: {
  selection: SelectedSatellite
  positionError: string
  discos: DiscosMetadata
  serverEpoch: number
}) {
  const { selectedId, dataSource, selectedSatellite, selectedPosition } = selection
  const { discosMetadata, discosLoading, discosError } = discos
  const orbitalParameters = selectedPosition?.orbital_parameters
  const positionMessage = positionError || (selectedPosition ? '' : 'Calculating position…')
  return <>
    <div className="position-card">
      <div className="card-head"><span><LocateFixed size={14}/> Predicted position</span><span className="live-text">SGP4</span></div>
      <StatusMessage message={positionMessage} error={Boolean(positionError)}/>
      <div className="coords-grid">
        <div><small>Latitude</small><strong>{selectedPosition ? formatLatitude(selectedPosition.latitude) : '—'}</strong></div>
        <div><small>Longitude</small><strong>{selectedPosition ? formatLongitude(selectedPosition.longitude) : '—'}</strong></div>
      </div>
    </div>
    <DiscosCard entry={discosLoading || discosError ? null : discosMetadata} error={Boolean(discosError)} catalogueName={selectedSatellite?.name}
      message={discosLoading ? 'Loading ESA metadata…' : discosError || 'No ESA metadata record is available for this NORAD ID.'}/>
    {selectedSatellite && <MissionSummary key={`${dataSource}:${selectedId}:${serverEpoch}`} url={`${API}/satellites/${selectedId}/mission-summary?source=${dataSource}`}/>}
    {(selectedSatellite?.mission_collections?.length || selectedPosition) && <section className="orbit-types" aria-labelledby="orbit-types-heading">
      <h2 id="orbit-types-heading" className="section-label details-label">Mission and orbit type</h2>
      {selectedSatellite?.mission_collections?.length ? <p className="orbit-type-line"><b>{selectedSatellite.mission_collections.map((id) => missionCollections[id]).join(' · ')}</b> collection</p> : null}
      {selectedPosition && (selectedPosition.orbit_tags?.length ? selectedPosition.orbit_tags.map((tag) =>
        <p key={tag} className="orbit-type-line"><span className="orbit-tag">{tag}</span> <b>{orbitTagInfo[tag].label}.</b> {orbitTagInfo[tag].description}</p>) :
        <p className="orbit-type-line">Neither sun-synchronous nor polar.</p>)}
    </section>}
    <section aria-labelledby="orbital-details-heading">
      <h2 id="orbital-details-heading" className="section-label details-label">Orbital details</h2>
      <dl className="metric-grid">
        <div className="metric"><dt>Inclination</dt><dd>{orbitalParameters ? `${orbitalParameters.inclination_deg.toFixed(2)}°` : '—'}</dd><dd>Orbit tilt relative to Earth’s equator.</dd></div>
        <div className="metric"><dt>Eccentricity</dt><dd>{orbitalParameters?.eccentricity?.toFixed(4) ?? '—'}</dd><dd>How elongated the orbit is. A circle has a value of 0.</dd></div>
        <div className="metric"><dt>Apogee</dt><dd>{orbitalParameters ? `${formatNumber(orbitalParameters.apogee_altitude_km)} km` : '—'}</dd><dd>Estimated altitude at the farthest point.</dd></div>
        <div className="metric"><dt>Perigee</dt><dd>{orbitalParameters ? `${formatNumber(orbitalParameters.perigee_altitude_km)} km` : '—'}</dd><dd>Estimated altitude at the closest point.</dd></div>
        <div className="metric"><dt>Node drift</dt><dd>{orbitalParameters?.nodal_precession_deg_per_day != null ? `${orbitalParameters.nodal_precession_deg_per_day >= 0 ? '+' : ''}${orbitalParameters.nodal_precession_deg_per_day.toFixed(3)}°/day` : '—'}</dd><dd>How fast Earth’s bulge turns the orbit plane. The Sun moves +0.986°/day.</dd></div>
        {orbitalParameters?.ltan_hours != null && <div className="metric"><dt>Node local time</dt><dd>{formatSolarTime(orbitalParameters.ltan_hours)} / {formatSolarTime((orbitalParameters.ltan_hours + 12) % 24)}</dd><dd>Local solar time at the northbound / southbound equator crossing, at TLE epoch.</dd></div>}
      </dl>
    </section>
  </>
}
