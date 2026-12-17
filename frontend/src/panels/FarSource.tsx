import { MapPin, Orbit, Sparkles } from 'lucide-react'
import type { FarSelection } from '../far/useFarView'
import type { FarTarget } from '../lagrange'
import { formatLocalWithUtc, formatDate } from '../format'
import { formatLatLon } from '../far/surfaceSites'
import { bodyInSentence, planetName } from '../far/planetBodies'

/** The name of what a far view shows: the picked spacecraft, or the view's title (a planet, L1/L2, a preset). */
export function farObjectName(farTarget: FarTarget, far: FarSelection) {
  if (far.deepSpacecraft) return far.deepSpacecraft.name
  if (far.farSpacecraft) return far.farSpacecraft.name
  return farTarget.kind === 'point' ? far.lagrangeViewTitle : far.deepViewTitle
}

const worldName = (key: string) => key === 'moon' ? 'the Moon' : planetName(key)

/**
 * The Observation tab's note for a far selection, saying why it has no passes in words that fit it:
 * a lander or rover on another world, an orbiter at another planet, a far spacecraft, or a view.
 */
export function farPassesNote(farTarget: FarTarget, far: FarSelection) {
  const site = far.surfaceSite
  const deep = far.deepSpacecraft
  const body = site?.body ?? (deep && deep.classification !== 'deep-space' ? deep.classification.split(':')[1] ?? '' : '')
  if (site || deep?.surface) return `Passes aren’t predicted for objects on other planets or moons. ${site?.name ?? deep?.name} is on ${worldName(body)}, so it never rises and sets over a ground station the way an Earth satellite does.`
  if (deep && body) return `Passes aren’t predicted for spacecraft at other planets. ${deep.name} orbits ${worldName(body)}, so it never rises and sets over a ground station the way an Earth satellite does.`
  if (deep || far.farSpacecraft) return `Passes aren’t predicted for ${farObjectName(farTarget, far)}. Far spacecraft are well beyond Earth orbit, so they don’t rise and set over a ground station the way satellites do.`
  return `Passes aren’t predicted for the ${farObjectName(farTarget, far)} view. Only satellites orbiting Earth rise and set over a ground station.`
}

/** Observation tab note: ground-station passes only apply to satellites orbiting Earth. */
export function FarPassesNotice({ note }: { note: string }) {
  return <p className="pass-result" role="status">{note} Pick an Earth-orbiting satellite in the catalogue to see its passes.</p>
}

/** About tab card for a far spacecraft: where its positions come from, in place of the satellite TLE card. */
export function FarSourceCard({ farTarget, far }: { farTarget: FarTarget; far: FarSelection }) {
  const site = far.surfaceSite
  if (site) return <section className="tle-card">
    <div className="tle-heading"><span><MapPin size={14}/> Landing site</span></div>
    <p>{site.name}</p>
    <p className="tle-epoch">On <b>{planetName(site.body)}</b></p>
    <p className="tle-epoch">Landed <b>{formatDate(site.landed)}</b></p>
    <p className="tle-epoch">Location <b>{formatLatLon(site)}</b></p>
    <p>Shown at its published landing coordinates, turning with {bodyInSentence(site.body)}. JPL Horizons has no current positions for this craft.</p>
    <div className="tle-provider"><span className="provider-mark"><Sparkles size={12}/></span>
      Landing coordinates <i/> IAU rotation
    </div>
  </section>
  const spacecraft = far.deepSpacecraft ?? far.farSpacecraft
  const trajectory = far.deepSpacecraft ? far.deepTrajectory : far.farSpacecraft ? far.farTrajectory : undefined
  const times = trajectory?.series.times
  const start = times?.length ? new Date(times[0]).toISOString() : null
  const end = times?.length ? new Date(times[times.length - 1]).toISOString() : null
  const fetchedAt = trajectory?.fetchedAt
  return <section className="tle-card">
    <div className="tle-heading"><span><Orbit size={14}/> {spacecraft ? 'Trajectory source' : 'Position source'}</span></div>
    <p>{farObjectName(farTarget, far)}</p>
    {spacecraft && <p className="tle-epoch">JPL Horizons ID <b>{spacecraft.id}</b></p>}
    {start && end && <p className="tle-epoch">Loaded window <b>{formatLocalWithUtc(start)} – {formatLocalWithUtc(end)}</b></p>}
    {fetchedAt && <p className="tle-epoch">Fetched from Horizons <b><time dateTime={fetchedAt}>{formatLocalWithUtc(fetchedAt)}</time></b></p>}
    <p>
      {far.deepSpacecraft?.surface
        ? 'Horizons gives its landing spot. It stays fixed to the surface and turns with the planet. Satellite TLEs and SGP4 don’t apply.'
        : spacecraft
        ? 'Positions come from NASA JPL’s Horizons ephemerides, sampled over the loaded window and interpolated between samples. Satellite TLEs and SGP4 don’t apply this far from Earth.'
        : 'Planet and spacecraft positions in this view come from NASA JPL’s Horizons ephemerides.'}
    </p>
    <div className="tle-provider"><span className="provider-mark"><Sparkles size={12}/></span>
      <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons</a> <i/> Ephemeris
    </div>
  </section>
}
