import { formatDate, formatLatitude, formatLongitude } from '../format'
import { ChevronRight } from 'lucide-react'
import { StatusMessage } from '../SpacecraftInfo'
import { siteMission } from '../far/siteMissions'
import { SurfaceIcon, surfaceLabel } from '../far/SurfaceIcons'
import { sitesOn, formatLatLon, siteId, type SurfaceSite } from '../far/surfaceSites'
import { planetName } from '../far/planetBodies'
import { useWikipediaSummary } from '../far/wikipedia'
import type { FarTarget } from '../lagrange'
import type { DeepLive } from '../far/farLive'
import { SignalDelaySection } from '../SignalDelay'
import { SiteModel } from '../shape/SiteModel'

/** Landers and rovers at fixed landing sites on a body, oldest first. Pick one to fly to it. */
export function SurfaceSites({ body, name, onSelect }: { body: string; name: string; onSelect: (target: FarTarget) => void }) {
  const sites = sitesOn(body)
  if (!sites.length) return null
  return <section aria-labelledby="surface-sites-heading">
    <h2 id="surface-sites-heading" className="section-label details-label">Landing sites on {name} <span>{sites.length}</span></h2>
    <ul className="planet-spacecraft lunar-sites">
      {sites.map((site) => <li key={site.name}>
        <button type="button" onClick={() => onSelect({ kind: 'site', site: siteId(site) })}>
          <span className={`planet-spacecraft-icon${site.crewed ? ' crewed' : ''}`}><SurfaceIcon kind={site.kind} size={16}/></span>
          <span>
            <strong>{site.name}</strong>
            <small>{site.crewed ? 'Crewed landing' : surfaceLabel(site.kind)} · {formatDate(site.landed)} · {formatLatLon(site)}</small>
            <em>{site.note}</em>
          </span>
          <ChevronRight size={15} aria-hidden="true"/>
        </button>
      </li>)}
    </ul>
    <p className="metadata-credit">Published landing coordinates; JPL Horizons doesn’t track these, and crashes are left out.</p>
  </section>
}

/** Details for a selected landing site: where it is, mission facts and a Wikipedia summary. It sits still, so there is no orbit or speed. */
export function SurfaceSiteDetails({ site, live, time }: { site: SurfaceSite; live: DeepLive; time: Date }) {
  const mission = siteMission(site.name)
  // Type, body, landing date, distance and one-way signal delay are in the header, so they are not repeated here.
  return <>
    {mission && <section className="tle-card data-card" aria-label="Mission and spacecraft">
      <div className="metadata-grid">
        <div className="metadata-wide"><small>Mission</small><b>{mission.mission}</b></div>
        <div className="metadata-wide"><small>Operator</small><b>{mission.operator}</b></div>
        {mission.craft && <div className="metadata-wide"><small>Spacecraft</small><b>{mission.craft}</b></div>}
        {mission.crew && <div className="metadata-wide"><small>Crew on the surface</small><b>{mission.crew}</b></div>}
        <div><small>Launch</small><b>{formatDate(mission.launched)}</b></div>
      </div>
      <p className="lagrange-note"><b>Mission status:</b> {mission.status}</p>
      <div className="metadata-credit">From agency mission records.</div>
    </section>}
    <SiteModel key={site.name} siteName={site.name}/>
    {mission && <WikipediaSummary key={mission.wiki} title={mission.wiki}/>}
    <section aria-label="Landing site">
      <dl className="metric-grid">
        <div className="metric"><dt>Latitude</dt><dd>{formatLatitude(site.lat)}</dd></div>
        <div className="metric"><dt>Longitude</dt><dd>{formatLongitude(site.lon)}</dd></div>
      </dl>
      <p className="signal-note">{site.note}</p>
    </section>
    <SignalDelaySection name={site.name} seconds={live?.lightSeconds ?? null} time={time}/>
  </>
}

/** Mission summary from the intro of an English Wikipedia article. */
function WikipediaSummary({ title }: { title: string }) {
  const { result, state } = useWikipediaSummary(title)
  return <section className="about-card mission-card" aria-label="Mission summary">
    {result ? <>
      <p>{result.summary}</p>
      <div className="metadata-credit">
        Excerpt from <a href={result.url} target="_blank" rel="noreferrer">Wikipedia</a> ·{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
      </div>
    </> : <StatusMessage error={state === 'error'} message={state === 'error' ? 'Mission summary is temporarily unavailable.'
      : state === 'missing' ? 'No published mission summary was found for this mission.' : 'Loading mission summary…'}/>}
  </section>
}
