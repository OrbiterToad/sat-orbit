import { formatNumber } from '../format'
/**
 * Physical facts for planets in the Selected object tab, from NASA's Planetary Fact Sheet
 * (https://nssdc.gsfc.nasa.gov/planetary/factsheet/). Ceres, Makemake and Eris use JPL's planetary physical parameters
 * (https://ssd.jpl.nasa.gov/planets/phys_par.html); Eris's size is from its 2010 stellar occultation. Moon counts are confirmed moons as of March 2026.
 * Phobos and Deimos use JPL's satellite physical parameters (https://ssd.jpl.nasa.gov/sats/phys_par/).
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
  /** Null where it has never been measured. */
  tiltDeg: number | null
  moons: number
  meanTempC: number
}

export const PLANET_FACTS: Record<string, PlanetFacts> = {
  mercury: { summary: 'The smallest planet and the closest to the Sun. Its cratered surface swings from scorching days to freezing nights.', mass: 0.330, diameterKm: 4879, gravity: 3.7, rotationHours: 1407.6, yearDays: 88.0, tiltDeg: 0.03, moons: 0, meanTempC: 167 },
  venus: { summary: 'Wrapped in thick sulphuric-acid clouds over a carbon-dioxide atmosphere, it is the hottest planet. It spins slowly backwards.', mass: 4.87, diameterKm: 12104, gravity: 8.9, rotationHours: -5832.5, yearDays: 224.7, tiltDeg: 177.4, moons: 0, meanTempC: 464 },
  moon: { summary: 'Earth’s only natural satellite. It always shows Earth the same face, and twelve astronauts walked on it between 1969 and 1972.', mass: 0.0735, diameterKm: 3475, gravity: 1.6, rotationHours: 655.7, yearDays: 27.3, tiltDeg: 6.7, moons: 0, meanTempC: -20 },
  mars: { summary: 'A cold desert world with polar ice caps, the largest volcano in the Solar System and a fleet of orbiters and rovers.', mass: 0.642, diameterKm: 6792, gravity: 3.7, rotationHours: 24.6, yearDays: 687.0, tiltDeg: 25.2, moons: 2, meanTempC: -65 },
  phobos: { summary: 'The larger and closer moon of Mars, a dark, cratered lump that circles the planet three times a day. Its orbit is slowly shrinking. Japan’s MMX is on its way to bring back samples.', mass: 1.062e-8, diameterKm: 22.2, gravity: 0.006, rotationHours: 7.7, yearDays: 0.32, tiltDeg: 0, moons: 0, meanTempC: -40 },
  deimos: { summary: 'The smaller and farther moon of Mars. A deep layer of dust fills its craters, so it looks smoother than Phobos.', mass: 1.44e-9, diameterKm: 12.4, gravity: 0.003, rotationHours: 30.3, yearDays: 1.26, tiltDeg: 0, moons: 0, meanTempC: -40 },
  jupiter: { summary: 'The largest planet, a gas giant whose Great Red Spot is a storm wider than Earth. Its strong radiation belts challenge visiting spacecraft.', mass: 1898, diameterKm: 142984, gravity: 23.1, rotationHours: 9.9, yearDays: 4331, tiltDeg: 3.1, moons: 101, meanTempC: -110 },
  io: { summary: 'The most volcanic world known: Jupiter’s tides knead its interior, feeding hundreds of active volcanoes and lava lakes.', mass: 0.0893, diameterKm: 3643, gravity: 1.8, rotationHours: 42.5, yearDays: 1.77, tiltDeg: 0, moons: 0, meanTempC: -143 },
  europa: { summary: 'An icy moon with a salty ocean under its cracked shell, one of the best places to look for life. Europa Clipper arrives in 2030.', mass: 0.048, diameterKm: 3122, gravity: 1.31, rotationHours: 85.2, yearDays: 3.55, tiltDeg: 0.1, moons: 0, meanTempC: -171 },
  ganymede: { summary: 'The largest moon in the Solar System, bigger than Mercury, and the only one with its own magnetic field. ESA’s JUICE will orbit it.', mass: 0.148, diameterKm: 5268, gravity: 1.43, rotationHours: 171.7, yearDays: 7.15, tiltDeg: 0.3, moons: 0, meanTempC: -163 },
  callisto: { summary: 'An ancient, dark and heavily cratered moon, the most cratered surface known, with a possible ocean deep inside.', mass: 0.108, diameterKm: 4821, gravity: 1.24, rotationHours: 400.5, yearDays: 16.7, tiltDeg: 0, moons: 0, meanTempC: -139 },
  saturn: { summary: 'A gas giant with the brightest rings, made mostly of water ice. It is less dense than water.', mass: 568, diameterKm: 120536, gravity: 9.0, rotationHours: 10.7, yearDays: 10747, tiltDeg: 26.7, moons: 285, meanTempC: -140 },
  mimas: { summary: 'A small icy moon whose giant crater Herschel, a third of its width across, makes it look like a Death Star.', mass: 0.0000375, diameterKm: 396, gravity: 0.064, rotationHours: 22.6, yearDays: 0.94, tiltDeg: 0, moons: 0, meanTempC: -209 },
  enceladus: { summary: 'A bright icy moon that sprays water from an ocean under its south pole, feeding Saturn’s E ring. Cassini flew through the plumes.', mass: 0.000108, diameterKm: 504, gravity: 0.113, rotationHours: 32.9, yearDays: 1.37, tiltDeg: 0, moons: 0, meanTempC: -198 },
  tethys: { summary: 'Made almost entirely of water ice, with the huge Odysseus crater and the long Ithaca Chasma canyon.', mass: 0.000617, diameterKm: 1062, gravity: 0.146, rotationHours: 45.3, yearDays: 1.89, tiltDeg: 0, moons: 0, meanTempC: -187 },
  dione: { summary: 'An icy moon with bright cliffs of ice on its trailing side and perhaps an ocean deep below.', mass: 0.0011, diameterKm: 1123, gravity: 0.232, rotationHours: 65.7, yearDays: 2.74, tiltDeg: 0, moons: 0, meanTempC: -186 },
  rhea: { summary: 'Saturn’s second-largest moon, a cold ball of ice and rock covered in craters.', mass: 0.00231, diameterKm: 1527, gravity: 0.264, rotationHours: 108.4, yearDays: 4.52, tiltDeg: 0, moons: 0, meanTempC: -174 },
  titan: { summary: 'Saturn’s largest moon, with a thick nitrogen haze and lakes of liquid methane. ESA’s Huygens probe landed there in 2005.', mass: 0.1345, diameterKm: 5150, gravity: 1.35, rotationHours: 382.7, yearDays: 15.9, tiltDeg: 0.3, moons: 0, meanTempC: -179 },
  iapetus: { summary: 'A two-toned moon: one side is as dark as coal and the other as bright as snow, with a ridge around its equator.', mass: 0.00181, diameterKm: 1469, gravity: 0.223, rotationHours: 1903.7, yearDays: 79.3, tiltDeg: 0, moons: 0, meanTempC: -163 },
  uranus: { summary: 'An ice giant tipped on its side, so each pole gets decades of continuous sunlight and then darkness.', mass: 86.8, diameterKm: 51118, gravity: 8.7, rotationHours: -17.2, yearDays: 30589, tiltDeg: 97.8, moons: 29, meanTempC: -195 },
  neptune: { summary: 'The farthest planet, an ice giant with the fastest winds measured in the Solar System. Voyager 2 is the only spacecraft to have visited.', mass: 102, diameterKm: 49528, gravity: 11.0, rotationHours: 16.1, yearDays: 59800, tiltDeg: 28.3, moons: 16, meanTempC: -200 },
  pluto: { summary: 'A dwarf planet in the Kuiper Belt. New Horizons flew past in 2015 and found nitrogen-ice plains and mountains of water ice.', mass: 0.0130, diameterKm: 2376, gravity: 0.7, rotationHours: -153.3, yearDays: 90560, tiltDeg: 122.5, moons: 5, meanTempC: -225 },
  charon: { summary: 'Pluto’s largest moon, half as wide as Pluto itself, so the two circle a point in the space between them. New Horizons photographed its dark red north pole in 2015.', mass: 0.001586, diameterKm: 1212, gravity: 0.29, rotationHours: 153.3, yearDays: 6.39, tiltDeg: 0, moons: 0, meanTempC: -220 },
  ceres: { summary: 'The largest object in the asteroid belt and the closest dwarf planet. NASA’s Dawn orbited it from 2015 to 2018 and found bright salt deposits in Occator crater.', mass: 0.000938, diameterKm: 964, gravity: 0.27, rotationHours: 9.07, yearDays: 1683, tiltDeg: 4, moons: 0, meanTempC: -105 },
  makemake: { summary: 'A reddish, icy dwarf planet beyond Neptune, coated in frozen methane. No spacecraft has visited and its surface has never been mapped, so its globe here is a plain colour.', mass: 0.0031, diameterKm: 1434, gravity: 0.4, rotationHours: 22.8, yearDays: 112_329, tiltDeg: null, moons: 1, meanTempC: -239 },
  eris: { summary: 'Slightly smaller than Pluto but heavier. Its discovery in 2005 led to the term “dwarf planet”. No spacecraft has visited and its surface has never been mapped, so its globe here is a plain colour.', mass: 0.0166, diameterKm: 2326, gravity: 0.82, rotationHours: 378.7, yearDays: 203_649, tiltDeg: null, moons: 1, meanTempC: -231 },
}

export function formatRotation(hours: number) {
  const value = Math.abs(hours)
  const text = value >= 48 ? `${(value / 24).toFixed(1)} days` : `${value.toFixed(1)} h`
  return hours < 0 ? `${text}, backwards` : text
}

export function formatYear(days: number) {
  return days >= 1000 ? `${(days / 365.25).toFixed(1)} years` : `${Math.round(days)} days`
}

const superscript = (value: number) => String(value).replace(/\d/g, (digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)])

export function formatMass(mass: number) {
  // Small moons read better in their own power of ten: 3.75 × 10¹⁹ kg rather than 0.0000375 × 10²⁴ kg.
  if (mass < 0.01) {
    const exponent = Math.floor(Math.log10(mass)) + 24
    return `${(mass * 10 ** (24 - exponent)).toPrecision(3)} × 10${superscript(exponent)} kg`
  }
  return `${mass >= 100 ? formatNumber(mass) : mass.toPrecision(3)} × 10²⁴ kg`
}
