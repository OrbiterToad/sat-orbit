import { formatNumber, formatNumberUpTo } from '../format'
/**
 * Reference stars for the "Star names" overlay: the brightest stars in the night sky, a few
 * well-known pattern stars, and the nearest stars to the Sun (out to ~12 light-years).
 * Positions are J2000 right ascension (hours, minutes, seconds) and declination
 * (degrees, arcminutes, arcseconds); magnitudes are apparent V; distances are in light-years.
 */
export type ReferenceStar = {
  name: string
  ra: [number, number, number]
  dec: [number, number, number]
  magnitude: number
  distanceLy: number
  /** Put the name on the left of the ring where it would cover a neighbour. */
  labelLeft?: boolean
}

/** Stars closer than this are drawn as "nearby stars" (different ring colour). */
export const NEARBY_LIMIT_LY = 12.5

// Negative declinations keep the sign on the degrees, written -0 less than one degree south of the equator.
export const REFERENCE_STARS: ReferenceStar[] = [
  // Brightest stars
  { name: 'Sirius', ra: [6, 45, 8.9], dec: [-16, 42, 58], magnitude: -1.46, distanceLy: 8.6 },
  { name: 'Canopus', ra: [6, 23, 57.1], dec: [-52, 41, 45], magnitude: -0.74, distanceLy: 310 },
  { name: 'Alpha Centauri', ra: [14, 39, 36.5], dec: [-60, 50, 2], magnitude: -0.27, distanceLy: 4.37, labelLeft: true },
  { name: 'Arcturus', ra: [14, 15, 39.7], dec: [19, 10, 57], magnitude: -0.05, distanceLy: 36.7 },
  { name: 'Vega', ra: [18, 36, 56.3], dec: [38, 47, 1], magnitude: 0.03, distanceLy: 25 },
  { name: 'Capella', ra: [5, 16, 41.4], dec: [45, 59, 53], magnitude: 0.08, distanceLy: 42.9 },
  { name: 'Rigel', ra: [5, 14, 32.3], dec: [-8, 12, 6], magnitude: 0.13, distanceLy: 860 },
  { name: 'Procyon', ra: [7, 39, 18.1], dec: [5, 13, 30], magnitude: 0.34, distanceLy: 11.5 },
  { name: 'Achernar', ra: [1, 37, 42.8], dec: [-57, 14, 12], magnitude: 0.46, distanceLy: 139 },
  { name: 'Betelgeuse', ra: [5, 55, 10.3], dec: [7, 24, 25], magnitude: 0.5, distanceLy: 550 },
  { name: 'Hadar', ra: [14, 3, 49.4], dec: [-60, 22, 23], magnitude: 0.61, distanceLy: 390 },
  { name: 'Altair', ra: [19, 50, 47], dec: [8, 52, 6], magnitude: 0.76, distanceLy: 16.7 },
  { name: 'Acrux', ra: [12, 26, 35.9], dec: [-63, 5, 57], magnitude: 0.77, distanceLy: 320 },
  { name: 'Aldebaran', ra: [4, 35, 55.2], dec: [16, 30, 33], magnitude: 0.86, distanceLy: 65 },
  { name: 'Antares', ra: [16, 29, 24.4], dec: [-26, 25, 55], magnitude: 0.96, distanceLy: 550 },
  { name: 'Spica', ra: [13, 25, 11.6], dec: [-11, 9, 41], magnitude: 0.97, distanceLy: 250 },
  { name: 'Pollux', ra: [7, 45, 18.9], dec: [28, 1, 34], magnitude: 1.14, distanceLy: 33.8 },
  { name: 'Fomalhaut', ra: [22, 57, 39], dec: [-29, 37, 20], magnitude: 1.16, distanceLy: 25 },
  { name: 'Deneb', ra: [20, 41, 25.9], dec: [45, 16, 49], magnitude: 1.25, distanceLy: 2600 },
  { name: 'Mimosa', ra: [12, 47, 43.3], dec: [-59, 41, 19], magnitude: 1.25, distanceLy: 280 },
  { name: 'Regulus', ra: [10, 8, 22.3], dec: [11, 58, 2], magnitude: 1.35, distanceLy: 79 },
  { name: 'Adhara', ra: [6, 58, 37.5], dec: [-28, 58, 20], magnitude: 1.5, distanceLy: 430 },
  { name: 'Castor', ra: [7, 34, 36], dec: [31, 53, 18], magnitude: 1.58, distanceLy: 51 },
  { name: 'Shaula', ra: [17, 33, 36.5], dec: [-37, 6, 14], magnitude: 1.62, distanceLy: 570 },
  { name: 'Bellatrix', ra: [5, 25, 7.9], dec: [6, 20, 59], magnitude: 1.64, distanceLy: 250 },
  // Pattern stars that help find your way: the middle of Orion's belt, the Plough and the pole star
  { name: 'Alnilam (Orion’s Belt)', ra: [5, 36, 12.8], dec: [-1, 12, 7], magnitude: 1.69, distanceLy: 2000 },
  { name: 'Dubhe', ra: [11, 3, 43.7], dec: [61, 45, 3], magnitude: 1.79, distanceLy: 123 },
  { name: 'Alkaid', ra: [13, 47, 32.4], dec: [49, 18, 48], magnitude: 1.86, distanceLy: 104 },
  { name: 'Polaris', ra: [2, 31, 49.1], dec: [89, 15, 51], magnitude: 1.98, distanceLy: 430 },
  // Nearest stars to the Sun (most are too faint to see on the star map; the ring marks where they are)
  { name: 'Proxima Centauri', ra: [14, 29, 42.9], dec: [-62, 40, 46], magnitude: 11.13, distanceLy: 4.24, labelLeft: true },
  { name: "Barnard's Star", ra: [17, 57, 48.5], dec: [4, 41, 36], magnitude: 9.5, distanceLy: 5.96 },
  { name: 'Wolf 359', ra: [10, 56, 29.2], dec: [7, 0, 53], magnitude: 13.5, distanceLy: 7.86 },
  { name: 'Lalande 21185', ra: [11, 3, 20.2], dec: [35, 58, 12], magnitude: 7.5, distanceLy: 8.31 },
  { name: 'Luyten 726-8', ra: [1, 39, 1.3], dec: [-17, 57, 1], magnitude: 12.5, distanceLy: 8.7 },
  { name: 'Ross 154', ra: [18, 49, 49.4], dec: [-23, 50, 10], magnitude: 10.4, distanceLy: 9.7 },
  { name: 'Epsilon Eridani', ra: [3, 32, 55.8], dec: [-9, 27, 30], magnitude: 3.73, distanceLy: 10.5 },
  { name: '61 Cygni', ra: [21, 6, 53.9], dec: [38, 44, 58], magnitude: 5.2, distanceLy: 11.4 },
  { name: 'Tau Ceti', ra: [1, 44, 4.1], dec: [-15, 56, 15], magnitude: 3.5, distanceLy: 11.9 },
  { name: 'Epsilon Indi', ra: [22, 3, 21.7], dec: [-56, 47, 10], magnitude: 4.7, distanceLy: 11.9 },
]

/** Right ascension and declination in radians. */
export function starAngles(star: ReferenceStar) {
  const [h, m, s] = star.ra
  const [d, am, as] = star.dec
  const negative = d < 0 || Object.is(d, -0)
  const decDegrees = Math.abs(d) + am / 60 + as / 3600
  return {
    ra: ((h + m / 60 + s / 3600) * 15 * Math.PI) / 180,
    dec: ((negative ? -1 : 1) * decDegrees * Math.PI) / 180,
  }
}

/** "4.24 ly", "36.7 ly", "860 ly", "2,600 ly". */
export function formatLightYears(distance: number) {
  if (distance < 100) return `${formatNumberUpTo(distance, distance < 10 ? 2 : 1)} ly`
  return `${formatNumber(distance)} ly`
}
