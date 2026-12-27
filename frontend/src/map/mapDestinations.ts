import type { FarRow } from '../catalogue/farRows'
import { DWARF_PLANETS, MAIN_BODIES, moonsOf, PLANET_BODIES, planetName } from '../far/planetBodies'
import { siteById } from '../far/surfaceSites'
import type { FarTarget } from '../lagrange'

// Mission associations supplement the catalogue's orbit classifications. These never
// imply a current orbit. Only show missions present in the loaded Horizons list.
// https://science.nasa.gov/mission/europa-clipper/mission-faq/
// https://www.mmx.jaxa.jp/en/
// https://www.esa.int/missions/about-us/directorates/science/juice
const missions: { id: number; bodies: string[]; note: string }[] = [
  { id: -159, bodies: ['europa', 'jupiter'], note: 'Planned Europa flybys' },
  { id: -28, bodies: ['jupiter', 'ganymede', 'europa', 'callisto'], note: 'Planned Jupiter system tour' },
  { id: -239, bodies: ['phobos', 'mars', 'deimos'], note: 'Planned Phobos sample return' },
  { id: -31, bodies: ['jupiter', 'saturn'], note: 'Past flyby' },
  { id: -32, bodies: ['jupiter', 'saturn', 'uranus', 'neptune'], note: 'Past flyby' },
  { id: -98, bodies: ['pluto', 'jupiter'], note: 'Past flyby' },
  { id: -96, bodies: ['sun'], note: 'Solar mission' },
  { id: -144, bodies: ['sun'], note: 'Solar mission' },
]

export type Destination = { name: string; target: FarTarget | null; note?: string }
export const body = (key: string): Destination => ({
  name: planetName(key), target: key === 'earth' ? null : { kind: 'planet', planet: key },
})
export const planets = MAIN_BODIES.filter(key => key !== 'moon' && !DWARF_PLANETS.includes(key)).map(body)
export const dwarfPlanets = DWARF_PLANETS.map(body)

export function exploreBody(key: string, rows: FarRow[]) {
  const parent = key === 'moon' ? 'earth' : PLANET_BODIES[key]?.parent
  const moons = parent === 'earth' ? [] : moonsOf(parent ?? key).filter(moon => moon !== key).map(body)
  const orbiters: Destination[] = []
  const sites: Destination[] = []
  for (const { name, far } of rows) {
    if (far.place.sub !== key) continue
    if (far.place.region === 'planet') orbiters.push({ name, target: far.target })
    if (far.place.region === 'surface') sites.push({ name, target: far.target, note: far.surface === 'rover' ? 'Rover' : 'Lander' })
  }
  const related: Destination[] = []
  for (const { id, bodies, note } of missions) {
    if (!bodies.includes(key)) continue
    const row = rows.find(item => item.id === id && item.far.target.kind === 'deep')
    if (row && row.far.place.sub !== key) related.push({ name: row.name, target: row.far.target, note })
  }
  return { parent, moons, orbiters, sites, related }
}

export function exploreCraft(target: FarTarget, rows: FarRow[]): Destination[] {
  if (target.kind === 'site') {
    const site = siteById(target.site)
    return site ? [body(site.body)] : []
  }
  if (target.kind !== 'deep' && target.kind !== 'spacecraft') return []
  const place = rows.find(row => row.id === target.id && row.far.target.kind === target.kind)?.far.place
  if (place?.region === 'planet' || place?.region === 'surface') return [body(place.sub)]
  if (place?.region === 'lagrange' && (place.sub === 'L1' || place.sub === 'L2')) {
    return [{ name: place.sub, target: { kind: 'point', point: place.sub } }]
  }
  return missions.find(mission => mission.id === target.id)?.bodies.map(body) ?? []
}
