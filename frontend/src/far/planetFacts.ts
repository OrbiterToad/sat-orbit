import { formatNumber } from '../format'
/**
 * Physical facts for the Planets tab, from NASA's Planetary Fact Sheet
 * (https://nssdc.gsfc.nasa.gov/planetary/factsheet/). Moon counts are confirmed moons as of 2025.
 */
export type PlanetFacts = {
  summary: string
  /** Mass in 10²⁴ kg. */
  mass: number
  diameterKm: number
  gravity: number
  /** Sidereal rotation period in hours; negative means it spins backwards (retrograde). */
  rotationHours: number
  /** Orbital period in Earth days. */
  yearDays: number
  tiltDeg: number
  moons: number
  meanTempC: number
}

export const PLANET_FACTS: Record<string, PlanetFacts> = {
  mercury: { summary: 'The smallest planet and the closest to the Sun. Its cratered surface swings from scorching days to freezing nights.', mass: 0.330, diameterKm: 4879, gravity: 3.7, rotationHours: 1407.6, yearDays: 88.0, tiltDeg: 0.03, moons: 0, meanTempC: 167 },
  venus: { summary: 'Wrapped in thick sulphuric-acid clouds over a carbon-dioxide atmosphere, it is the hottest planet. It spins slowly backwards.', mass: 4.87, diameterKm: 12104, gravity: 8.9, rotationHours: -5832.5, yearDays: 224.7, tiltDeg: 177.4, moons: 0, meanTempC: 464 },
  moon: { summary: 'Earth’s only natural satellite. It always shows Earth the same face, and twelve astronauts walked on it between 1969 and 1972.', mass: 0.0735, diameterKm: 3475, gravity: 1.6, rotationHours: 655.7, yearDays: 27.3, tiltDeg: 6.7, moons: 0, meanTempC: -20 },
  mars: { summary: 'A cold desert world with polar ice caps, the largest volcano in the Solar System and a fleet of orbiters and rovers.', mass: 0.642, diameterKm: 6792, gravity: 3.7, rotationHours: 24.6, yearDays: 687.0, tiltDeg: 25.2, moons: 2, meanTempC: -65 },
  jupiter: { summary: 'The largest planet, a gas giant whose Great Red Spot is a storm wider than Earth. Its strong radiation belts challenge visiting spacecraft.', mass: 1898, diameterKm: 142984, gravity: 23.1, rotationHours: 9.9, yearDays: 4331, tiltDeg: 3.1, moons: 97, meanTempC: -110 },
  titan: { summary: 'Saturn’s largest moon, with a thick nitrogen haze and lakes of liquid methane. ESA’s Huygens probe landed there in 2005.', mass: 0.1345, diameterKm: 5150, gravity: 1.35, rotationHours: 382.7, yearDays: 15.9, tiltDeg: 0.3, moons: 0, meanTempC: -179 },
  saturn: { summary: 'A gas giant with the brightest rings, made mostly of water ice. It is less dense than water.', mass: 568, diameterKm: 120536, gravity: 9.0, rotationHours: 10.7, yearDays: 10747, tiltDeg: 26.7, moons: 274, meanTempC: -140 },
  uranus: { summary: 'An ice giant tipped on its side, so each pole gets decades of continuous sunlight and then darkness.', mass: 86.8, diameterKm: 51118, gravity: 8.7, rotationHours: -17.2, yearDays: 30589, tiltDeg: 97.8, moons: 29, meanTempC: -195 },
  neptune: { summary: 'The farthest planet, an ice giant with the fastest winds measured in the Solar System. Voyager 2 is the only spacecraft to have visited.', mass: 102, diameterKm: 49528, gravity: 11.0, rotationHours: 16.1, yearDays: 59800, tiltDeg: 28.3, moons: 16, meanTempC: -200 },
  pluto: { summary: 'A dwarf planet in the Kuiper Belt. New Horizons flew past in 2015 and found nitrogen-ice plains and mountains of water ice.', mass: 0.0130, diameterKm: 2376, gravity: 0.7, rotationHours: -153.3, yearDays: 90560, tiltDeg: 122.5, moons: 5, meanTempC: -225 },
}

export function formatRotation(hours: number) {
  const value = Math.abs(hours)
  const text = value >= 48 ? `${(value / 24).toFixed(1)} days` : `${value.toFixed(1)} h`
  return hours < 0 ? `${text}, backwards` : text
}

export function formatYear(days: number) {
  return days >= 1000 ? `${(days / 365.25).toFixed(1)} years` : `${Math.round(days)} days`
}

export function formatMass(mass: number) {
  return `${mass >= 100 ? formatNumber(mass) : mass.toPrecision(3)} × 10²⁴ kg`
}
