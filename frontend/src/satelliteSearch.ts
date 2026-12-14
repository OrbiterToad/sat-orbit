export type Satellite = {
  id: number
  norad_id: number
  name: string
  category: string
  tle_epoch: string
  tle_age_hours: number
  tle_stale: boolean
  is_demo?: boolean
}

export const featuredSatellites = new Map([
  [25544, { name: 'International Space Station', aliases: 'ISS' }],
  [20580, { name: 'Hubble Space Telescope', aliases: 'HST Hubble' }],
  [48274, { name: 'Tiangong Space Station', aliases: 'CSS Tianhe' }],
  [25994, { name: 'Terra', aliases: 'EOS AM-1' }],
  [49260, { name: 'Landsat 9', aliases: 'Landsat' }],
  [41866, { name: 'GOES-16', aliases: 'GOES 16' }],
])

export function satelliteDisplayName(satellite: Satellite) {
  return featuredSatellites.get(satellite.id)?.name ?? satellite.name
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
    const names = [satellite.name, feature?.name, feature?.aliases]
      .filter((value): value is string => Boolean(value))
      .map((name) => searchTokens(name).join(' '))
    const words = ['norad', 'id', id, ...names.flatMap((name) => name.split(' '))]

    if (id === idQuery) return [{ satellite, score: 0 }]
    if (names.includes(phrase)) return [{ satellite, score: 1 }]
    if (names.some((name) => name.startsWith(phrase))) return [{ satellite, score: 2 }]
    if (terms.every((term) => words.some((word) => word.startsWith(term)))) return [{ satellite, score: 3 }]
    if (terms.every((term) => words.some((word) => word.includes(term)))) return [{ satellite, score: 4 }]
    return []
  }).sort((left, right) => left.score - right.score).map(({ satellite }) => satellite)
}
