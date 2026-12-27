import type { OrbitTag } from '../satelliteSearch'
import { planetName } from '../far/planetBodies'

/** Where a catalogue entry is, for the orbit filter: a region, and a finer place within it. */
export type Region = 'earth' | 'lagrange' | 'deep' | 'planet' | 'surface'
export type Place = { region: Region; sub: string }
export type RegionFilter = { region: Region | 'ALL'; sub: string }
export const anyPlace: RegionFilter = { region: 'ALL', sub: 'ALL' }

export const regions: { id: Region; label: string }[] = [
  { id: 'earth', label: 'Earth orbit' },
  { id: 'lagrange', label: 'Lagrange' },
  { id: 'deep', label: 'Deep space' },
  { id: 'planet', label: 'At a planet' },
  { id: 'surface', label: 'On a surface' },
]

const earthClassTitles: Record<string, string> = {
  LEO: 'Low Earth orbit', MEO: 'Medium Earth orbit', GEO: 'Geosynchronous orbit', HEO: 'Highly elliptical orbit',
}
const lagrangeTitles: Record<string, string> = { L1: 'Sun–Earth L1', L2: 'Sun–Earth L2' }
// Planets and moons in order out from the Sun, so the list reads like the solar system.
const bodyOrder = ['mercury', 'venus', 'moon', 'mars', 'ceres', 'jupiter', 'saturn', 'titan', 'uranus', 'neptune', 'pluto']
const subOrder: Partial<Record<Region, string[]>> = { earth: ['LEO', 'MEO', 'GEO', 'HEO'], lagrange: ['L1', 'L2'], planet: bodyOrder, surface: bodyOrder }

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

/** The dropdown's words for a place; they also have to make sense alone, once the dropdown is closed. */
export function placeOptionLabel(region: Region, sub: string) {
  if (sub === 'ALL') return { earth: 'All Earth orbits', lagrange: 'L1 and L2', deep: 'Deep space', planet: 'At any planet', surface: 'On any surface' }[region]
  if (region === 'earth') return earthClassTitles[sub] ? `${sub} · ${earthClassTitles[sub]}` : sub
  if (region === 'lagrange') return lagrangeTitles[sub] ?? sub
  if (region === 'deep') return 'Deep space'
  return `${region === 'planet' ? 'At' : 'On'} ${sub === 'moon' ? 'the Moon' : planetName(sub)}`
}

export const orbitShapeLabels: Record<OrbitTag, string> = { SSO: 'Sun-synchronous', PO: 'Polar' }
