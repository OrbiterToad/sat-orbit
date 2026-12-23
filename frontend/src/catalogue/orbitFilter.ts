import type { OrbitTag } from '../satelliteSearch'
import { planetName } from '../far/planetBodies'

/** Where a catalogue entry is, for the orbit filter: a region, and a finer place within it. */
export type Region = 'earth' | 'lagrange' | 'deep' | 'planet' | 'surface'
export type Place = { region: Region; sub: string }
export type RegionFilter = { region: Region | 'ALL'; sub: string }
export const anyPlace: RegionFilter = { region: 'ALL', sub: 'ALL' }

export const regions: { id: Region; label: string; title: string }[] = [
  { id: 'earth', label: 'Earth orbit', title: 'Satellites orbiting Earth' },
  { id: 'lagrange', label: 'Lagrange', title: 'Spacecraft at the Sun–Earth L1 and L2 points' },
  { id: 'deep', label: 'Deep space', title: 'Probes travelling between the planets or leaving the solar system' },
  { id: 'planet', label: 'At a planet', title: 'Spacecraft orbiting another planet or moon' },
  { id: 'surface', label: 'On a surface', title: 'Landers and rovers on another planet or moon' },
]
export const regionLabel = (region: Region) => regions.find((item) => item.id === region)?.label ?? region

const earthClassTitles: Record<string, string> = {
  LEO: 'Low Earth orbit', MEO: 'Medium Earth orbit', GEO: 'Geostationary orbit', HEO: 'Highly elliptical orbit',
}
const lagrangeTitles: Record<string, string> = { L1: 'Sun–Earth L1', L2: 'Sun–Earth L2' }
// Planets and moons in order out from the Sun, so the chips read like the solar system.
const bodyOrder = ['mercury', 'venus', 'moon', 'mars', 'ceres', 'jupiter', 'saturn', 'titan', 'uranus', 'neptune', 'pluto']
const subOrder: Partial<Record<Region, string[]>> = { earth: ['LEO', 'MEO', 'GEO', 'HEO'], lagrange: ['L1', 'L2'], planet: bodyOrder, surface: bodyOrder }

/** The chip text and tooltip for a place within a region. */
export function subLabel(region: Region, sub: string) {
  if (region === 'earth') return { label: sub, title: earthClassTitles[sub] ?? sub }
  if (region === 'lagrange') return { label: sub, title: lagrangeTitles[sub] ?? sub }
  const name = sub === 'moon' ? 'Moon' : planetName(sub)
  return { label: name, title: region === 'planet' ? `Orbiting ${sub === 'moon' ? 'the Moon' : name}` : `On ${sub === 'moon' ? 'the Moon' : name}` }
}

export function sortSubs(region: Region, subs: string[]) {
  const order = subOrder[region] ?? []
  const rank = (sub: string) => order.includes(sub) ? order.indexOf(sub) : order.length
  return [...subs].sort((left, right) => rank(left) - rank(right) || left.localeCompare(right))
}

/** A far spacecraft's place from its Horizons classification ("L1", "deep-space", "planet-orbiter:mars"). */
export function farPlace(classification: string, surface?: unknown): Place {
  if (classification === 'L1' || classification === 'L2') return { region: 'lagrange', sub: classification }
  if (classification.startsWith('planet-orbiter:')) return { region: surface ? 'surface' : 'planet', sub: classification.split(':')[1] ?? '' }
  return { region: 'deep', sub: 'deep-space' }
}

export const matchesPlace = (place: Place, filter: RegionFilter) =>
  filter.region === 'ALL' || (place.region === filter.region && (filter.sub === 'ALL' || place.sub === filter.sub))

/** The words for an active place filter, for the removable chip beside search. */
export function placeFilterLabel(filter: RegionFilter) {
  if (filter.region === 'ALL') return ''
  if (filter.sub === 'ALL') return regionLabel(filter.region)
  const { label } = subLabel(filter.region, filter.sub)
  return filter.region === 'planet' ? `At ${filter.sub === 'moon' ? 'the Moon' : label}`
    : filter.region === 'surface' ? `On ${filter.sub === 'moon' ? 'the Moon' : label}` : label
}

export const orbitShapeLabels: Record<OrbitTag, string> = { SSO: 'Sun-synchronous', PO: 'Polar' }
