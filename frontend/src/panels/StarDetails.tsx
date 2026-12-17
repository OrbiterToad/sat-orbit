import { formatNumber, formatNumberUpTo } from '../format'
import { useEffect } from 'react'
import { ExternalLink } from 'lucide-react'
import { Measurements, ObjectTitle } from './HeaderParts'
import type { GroundStation } from '../api'
import { REFERENCE_STARS, formatLightYears, starAngles, type ReferenceStar } from '../map/starCatalogue'
import { STAR_FACTS, displayDesignation, spectralColour, visibilityNote } from '../map/starFacts'

const DEG = Math.PI / 180
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

/** Altitude and azimuth (degrees) of a star for an observer, from its J2000 position (good to well under a degree). */
function horizonPosition(star: ReferenceStar, latitude: number, longitude: number, time: Date) {
  const { ra, dec } = starAngles(star)
  const daysSinceJ2000 = time.getTime() / 86_400_000 + 2_440_587.5 - 2_451_545
  const siderealDegrees = 280.46061837 + 360.98564736629 * daysSinceJ2000 + longitude
  const hourAngle = siderealDegrees * DEG - ra
  const lat = latitude * DEG
  const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hourAngle)
  const altitude = Math.asin(sinAlt)
  const azimuth = Math.atan2(-Math.cos(dec) * Math.sin(hourAngle), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(hourAngle))
  return { altitude: altitude / DEG, azimuth: ((azimuth / DEG) + 360) % 360, decDegrees: dec / DEG }
}

function skyLine(star: ReferenceStar, station: GroundStation, time: Date) {
  const { altitude, azimuth, decDegrees } = horizonPosition(star, station.latitude, station.longitude, time)
  const north = station.latitude >= 0
  const colatitude = 90 - Math.abs(station.latitude)
  const circumpolar = north ? decDegrees > colatitude : decDegrees < -colatitude
  const neverRises = north ? decDegrees < -colatitude : decDegrees > colatitude
  if (neverRises) return `Never rises at ${station.name}.`
  const where = altitude > 0
    ? `${Math.round(altitude)}° above the ${COMPASS[Math.round(azimuth / 45) % 8]} horizon`
    : `Below the horizon (${String(Math.round(altitude)).replace("-", "−")}°)`
  return `${where} at ${station.name}${circumpolar ? ', and never sets there' : ''}.`
}

/** When the light seen now left the star, from its distance. */
function lightLeft(distanceLy: number, time: Date) {
  const year = Math.round(time.getUTCFullYear() - distanceLy)
  if (distanceLy < 20) return `Its light left it ${formatNumberUpTo(distanceLy, distanceLy < 10 ? 2 : 1)} years ago.`
  return year > 0 ? `Its light left it around the year ${year}.` : `Its light left it around ${formatNumber(-year + 1)} BC.`
}

function formatRa([h, m, s]: ReferenceStar['ra']) {
  return `${h}h ${String(m).padStart(2, '0')}m ${Math.round(s).toString().padStart(2, '0')}s`
}

function formatDec(dec: ReferenceStar['dec']) {
  const [d, m, s] = dec
  const negative = d < 0 || Object.is(d, -0)
  return `${negative ? '−' : '+'}${Math.abs(d)}° ${String(m).padStart(2, '0')}′ ${String(Math.round(s)).padStart(2, '0')}″`
}

/** Name, kind and headline numbers of the clicked star, pinned at the top of the Selected object tab. */
export function StarHeader({ index }: { index: number }) {
  const star = REFERENCE_STARS[index]
  if (!star) return null
  const facts = STAR_FACTS[star.name]
  return <>
    <ObjectTitle name={star.name} where="Star" id={facts ? `${displayDesignation(facts.id)} · ${facts.constellation}` : null}/>
    <Measurements items={[
      { label: 'Distance', value: formatLightYears(star.distanceLy) },
      { label: 'Brightness', value: `mag ${star.magnitude.toFixed(2).replace('-', '−')}` },
      { label: 'Type', value: facts?.spectralType ?? null },
    ]}/>
  </>
}

/** Details of the clicked star in the Selected object tab: what it is, where it sits in the sky, and links. */
export function StarDetails({ index, station, time, onClose }: {
  index: number
  station: GroundStation | null
  time: Date
  onClose: () => void
}) {
  const star = REFERENCE_STARS[index]
  const facts = star && STAR_FACTS[star.name]

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!star) return null
  const spectral = facts && spectralColour(facts.spectralType)

  return <section className="star-info" aria-label={`${star.name} details`}>
    {facts && <p className="star-info-about">{facts.about}</p>}
    <dl className="star-info-grid">
      {spectral && <div><dt>Colour</dt><dd><i className="star-info-dot" style={{ background: spectral.colour }} aria-hidden="true"/>{spectral.name}</dd></div>}
      <div><dt>Right ascension</dt><dd>{formatRa(star.ra)}</dd></div>
      <div><dt>Declination</dt><dd>{formatDec(star.dec)}</dd></div>
    </dl>
    <ul className="star-info-notes">
      <li>{visibilityNote(star.magnitude)} from a dark site.</li>
      <li>{lightLeft(star.distanceLy, time)}</li>
      {station && <li>{skyLine(star, station, time)}</li>}
    </ul>
    {facts && <p className="star-info-links">
      <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(facts.wiki)}`} target="_blank" rel="noreferrer">Wikipedia<ExternalLink size={12} aria-hidden="true"/></a>
      <a href={`https://simbad.cds.unistra.fr/simbad/sim-id?Ident=${encodeURIComponent(facts.id)}`} target="_blank" rel="noreferrer">SIMBAD<ExternalLink size={12} aria-hidden="true"/></a>
    </p>}
  </section>
}
