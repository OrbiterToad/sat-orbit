import { tidyName } from './nameCasing'

export type Satellite = {
  id: number
  norad_id: number
  name: string
  category: string
  tle_epoch: string
  tle_age_hours: number
  tle_stale: boolean
  is_demo?: boolean
  orbit_tags?: OrbitTag[]
  mission_collections?: MissionCollection[]
  object_kind?: 'payload' | 'rocket-body' | 'debris'
  /** In CelesTrak's "last 30 days" group: launched (catalogued) in the last 30 days. */
  recently_launched?: boolean
  /** International designator, such as 2026-123A; its launch number orders recent launches. */
  cospar_id?: string | null
  /** Other names to match in search (far spacecraft: Horizons name and aliases). */
  aliases?: string
  /** From the TLE's mean motion, for the catalogue row's third line (Earth satellites only). */
  inclination_deg?: number
  period_minutes?: number
  perigee_km?: number
  apogee_km?: number
}

export type OrbitTag = 'SSO' | 'PO'
export const orbitTagInfo: Record<OrbitTag, { label: string; description: string }> = {
  SSO: { label: 'Sun-synchronous', description: 'The orbit plane turns with the Sun, so it passes over each place at about the same local solar time.' },
  PO: { label: 'Polar', description: 'Inclined within about 10° of 90°, so the orbit passes near both poles and covers almost all of Earth.' },
}

export const missionCollections = {
  weather: 'Weather',
  'earth-observation': 'Earth observation',
  navigation: 'Navigation',
  stations: 'Space stations',
  science: 'Telescopes & science',
} as const
export type MissionCollection = keyof typeof missionCollections

export const featuredSatellites = new Map([
  [25544, { name: 'International Space Station', aliases: 'ISS' }],
  [20580, { name: 'Hubble Space Telescope', aliases: 'HST Hubble' }],
  [48274, { name: 'Tiangong Space Station', aliases: 'CSS Tianhe' }],
  [49260, { name: 'Landsat 9', aliases: 'Landsat' }],
  [43873, { name: 'GPS III SV01', aliases: 'GPS BIII-1 Vespucci navigation' }],
  [41866, { name: 'GOES-16', aliases: 'GOES 16' }],
  // Far-away spacecraft use their (negative) JPL Horizons IDs.
  [-170, { name: 'James Webb Space Telescope', aliases: 'JWST Webb' }],
  [-21, { name: 'SOHO', aliases: 'Solar and Heliospheric Observatory' }],
  [-74, { name: 'Mars Reconnaissance Orbiter', aliases: 'MRO' }],
  [-61, { name: 'Juno', aliases: 'Jupiter' }],
  [-31, { name: 'Voyager 1', aliases: 'Voyager' }],
])

/** The name to show: a featured name, else CelesTrak's capitals tidied (far craft already have normal casing). */
export function satelliteDisplayName(satellite: Satellite) {
  return featuredSatellites.get(satellite.id)?.name ?? (satellite.id > 0 ? tidyName(satellite.name) : satellite.name)
}

export function searchTokens(text: string) {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? []
}

export function rankSatellites(satellites: Satellite[], query: string) {
  const terms = searchTokens(query)
  if (!terms.length) return satellites
  const phrase = terms.join(' ')
  const idQuery = phrase.replace(/^norad (?:id )?/, '')

  return satellites.flatMap((satellite) => {
    const id = String(satellite.norad_id)
    const feature = featuredSatellites.get(satellite.id)
    const names = [satellite.name, feature?.name, feature?.aliases, satellite.aliases]
      .filter((value): value is string => Boolean(value))
      .map((name) => searchTokens(name).join(' '))
    const words = ['norad', 'id', id, ...names.flatMap((name) => name.split(' '))]

    if (id === idQuery) return [{ satellite, score: 0 }]
    // An exact name beats an exact alias: "jupiter" is the planet first, then Juno (alias Jupiter).
    if (names.slice(0, feature ? 2 : 1).includes(phrase)) return [{ satellite, score: 1 }]
    if (names.includes(phrase)) return [{ satellite, score: 1.5 }]
    if (names.some((name) => name.startsWith(phrase))) return [{ satellite, score: 2 }]
    if (terms.every((term) => words.some((word) => word.startsWith(term)))) return [{ satellite, score: 3 }]
    if (terms.every((term) => words.some((word) => word.includes(term)))) return [{ satellite, score: 4 }]
    return []
  }).sort((left, right) => left.score - right.score)
    // Matches inside a word ("iss" in "Mission") only count when nothing matches from the start of a word.
    .filter(({ score }, _index, ranked) => score < 4 || ranked[0].score === 4)
    .map(({ satellite }) => satellite)
}
