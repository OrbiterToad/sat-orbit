import { SurfaceIcon, surfaceLabel } from '../far/SurfaceIcons'
import { sitesOn, formatLatLon } from '../far/surfaceSites'

/** Landers and rovers at fixed landing sites on a body, oldest first, as marked on its 3D globe. */
export function SurfaceSites({ body, name }: { body: string; name: string }) {
  const sites = sitesOn(body)
  if (!sites.length) return null
  return <section aria-labelledby="surface-sites-heading">
    <h3 id="surface-sites-heading" className="section-label details-label">Landing sites on {name} <span>{sites.length}</span></h3>
    <ul className="planet-spacecraft lunar-sites">
      {sites.map((site) => <li key={site.name}>
        <span className={`planet-spacecraft-icon${site.crewed ? ' crewed' : ''}`}><SurfaceIcon kind={site.kind} size={16}/></span>
        <span>
          <strong>{site.name}</strong>
          <small>{site.crewed ? 'Crewed landing' : surfaceLabel(site.kind)} · {site.landed} · {formatLatLon(site)}</small>
          <em>{site.note}</em>
        </span>
      </li>)}
    </ul>
    <p className="metadata-credit">Marked on the 3D globe at their published landing coordinates; crewed landings in gold. JPL Horizons doesn’t track these, and crashes are left out.</p>
  </section>
}
