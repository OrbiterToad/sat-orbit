import { useEffect, useState } from 'react'
import { ChevronRight, Database } from 'lucide-react'
import { StatusMessage } from '../SpacecraftInfo'
import { siteMission } from '../far/siteMissions'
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

/** Details for a selected landing site: where it is, mission facts and a Wikipedia summary. It sits still, so there is no orbit or speed. */
export function SurfaceSiteDetails({ site }: { site: SurfaceSite }) {
  const mission = siteMission(site.name)
  const rows: [string, string][] = [
    ['Type', site.crewed ? 'Crewed landing' : surfaceLabel(site.kind)],
    ['Body', planetName(site.body)],
    ['Landed', site.landed],
    ['Location', formatLatLon(site)],
  ]
  return <>
    {mission && <section className="tle-card data-card">
      <div className="tle-heading"><span><Database size={13}/> Mission and spacecraft</span><span className="data-source-tag">Mission records</span></div>
      <div className="metadata-grid">
        <div className="metadata-wide"><small>Mission</small><b>{mission.mission}</b></div>
        <div className="metadata-wide"><small>Operator</small><b>{mission.operator}</b></div>
        {mission.craft && <div className="metadata-wide"><small>Spacecraft</small><b>{mission.craft}</b></div>}
        {mission.crew && <div className="metadata-wide"><small>Crew on the surface</small><b>{mission.crew}</b></div>}
        <div><small>Launch</small><b>{mission.launched}</b></div>
        <div><small>Landing</small><b>{site.landed}</b></div>
      </div>
      <p className="lagrange-note">Status: {mission.status}</p>
      <div className="metadata-credit">Kept by hand from agency mission records; ESA DISCOS and JPL Horizons don’t cover this {site.kind}.</div>
    </section>}
    {mission && <WikipediaSummary key={mission.wiki} title={mission.wiki}/>}
    <section aria-labelledby="surface-site-heading">
      <h3 id="surface-site-heading" className="section-label details-label">Landing site</h3>
      <dl className="metric-grid">
        {rows.map(([label, value]) => <div key={label} className="metric"><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <p className="signal-note">{site.note}</p>
      <p className="metadata-credit">Published landing coordinates, drawn on the body’s rotating globe.</p>
    </section>
  </>
}

type WikiSummary = { extract?: string; type?: string; content_urls?: { desktop?: { page?: string } } }

/** Shortens a Wikipedia intro to whole sentences, about as long as the satellites' mission summaries. */
function shorten(text: string, limit = 600) {
  if (text.length <= limit) return text
  const cut = text.slice(0, limit)
  const end = cut.lastIndexOf('. ')
  return end > 200 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`
}

/** Mission summary from the intro of an English Wikipedia article, fetched straight from Wikipedia's REST API (it allows browser requests). */
function WikipediaSummary({ title }: { title: string }) {
  const [result, setResult] = useState<{ summary: string; url: string } | null>(null)
  const [state, setState] = useState<'loading' | 'missing' | 'error'>('loading')
  useEffect(() => {
    const controller = new AbortController()
    const path = encodeURIComponent(title.replace(/ /g, '_'))
    fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${path}`, { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) { setState('missing'); return }
        if (!response.ok) throw new Error('Wikipedia lookup failed')
        const data = await response.json() as WikiSummary
        const summary = data.type !== 'disambiguation' ? data.extract?.trim() : ''
        if (!summary) { setState('missing'); return }
        setResult({ summary: shorten(summary), url: data.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${path}` })
      })
      .catch(() => { if (!controller.signal.aborted) setState('error') })
    return () => controller.abort()
  }, [title])

  return <section className="about-card mission-card">
    <h3>Mission summary</h3>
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
