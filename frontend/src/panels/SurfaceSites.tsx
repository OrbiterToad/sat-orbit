import { ChevronRight } from 'lucide-react'
import { SurfaceIcon, surfaceLabel } from '../far/SurfaceIcons'
import { sitesOn, formatLatLon, siteId, type SurfaceSite } from '../far/surfaceSites'
import { planetName } from '../far/planetBodies'
import type { FarTarget } from '../lagrange'

/** Landers and rovers at fixed landing sites on a body, oldest first. Pick one to fly to it. */
export function SurfaceSites({ body, name, onSelect }: { body: string; name: string; onSelect: (target: FarTarget) => void }) {
  const sites = sitesOn(body)
  if (!sites.length) return null
  return <section aria-labelledby="surface-sites-heading">
    <h3 id="surface-sites-heading" className="section-label details-label">Landing sites on {name} <span>{sites.length}</span></h3>
    <ul className="planet-spacecraft lunar-sites">
      {sites.map((site) => <li key={site.name}>
        <button type="button" onClick={() => onSelect({ kind: 'site', site: siteId(site) })}>
          <span className={`planet-spacecraft-icon${site.crewed ? ' crewed' : ''}`}><SurfaceIcon kind={site.kind} size={16}/></span>
          <span>
            <strong>{site.name}</strong>
            <small>{site.crewed ? 'Crewed landing' : surfaceLabel(site.kind)} · {site.landed} · {formatLatLon(site)}</small>
            <em>{site.note}</em>
          </span>
          <ChevronRight size={15} aria-hidden="true"/>
        </button>
      </li>)}
    </ul>
    <p className="metadata-credit">Published landing coordinates; JPL Horizons doesn’t track these, and crashes are left out. Also listed under RV in the catalogue.</p>
  </section>
}

/** Details for a selected landing site: it sits still on the surface, so there is no orbit or speed to compute. */
export function SurfaceSiteDetails({ site }: { site: SurfaceSite }) {
  const rows: [string, string][] = [
    ['Type', site.crewed ? 'Crewed landing' : surfaceLabel(site.kind)],
    ['Body', planetName(site.body)],
    ['Landed', site.landed],
    ['Location', formatLatLon(site)],
    ['Ground speed', '0 km/h'],
  ]
  return <section aria-labelledby="surface-site-heading">
    <h3 id="surface-site-heading" className="section-label details-label">Landing site</h3>
    <dl className="metric-grid">
      {rows.map(([label, value]) => <div key={label} className="metric"><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <p className="signal-note">{site.note}</p>
    <p className="metadata-credit">Published landing coordinates, drawn on the body’s rotating globe. JPL Horizons doesn’t track this {site.kind}.</p>
  </section>
}
