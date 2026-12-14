// Ports of the backend's TLE-derived classifications (backend/app/services/orbit_classification.py and
// TLE.category in tle_service.py), so satellites computed in the browser look the same as backend ones.
import type { OrbitTag } from '../satelliteSearch'

const earthGm = 398600.4418
const earthRadiusKm = 6378.137
const earthJ2 = 1.08262668e-3
const sunMeanMotionDegPerDay = 360 / 365.2422
const staleAfterHours = 72
const toRadians = Math.PI / 180

export type TleRecord = { name: string; line1: string; line2: string; is_demo?: boolean }

export function noradId(line1: string) {
  const field = line1.slice(2, 7)
  // Alpha-5: a leading letter stands for 10–33 (I and O are skipped).
  if (/^[A-Z]/.test(field)) {
    const letter = field.charCodeAt(0) - 55
    return (letter - (field[0] > 'I' ? 1 : 0) - (field[0] > 'O' ? 1 : 0)) * 10_000 + Number(field.slice(1))
  }
  return Number(field)
}

export function meanElements(line2: string) {
  return {
    inclination: Number(line2.slice(8, 16)),
    raan: Number(line2.slice(17, 25)),
    eccentricity: Number(line2.slice(26, 33)) / 10_000_000,
    meanMotion: Number(line2.slice(52, 63)),
  }
}

export function tleEpoch(line1: string) {
  const year = Number(line1.slice(18, 20))
  const day = Number(line1.slice(20, 32))
  const fullYear = year < 57 ? 2000 + year : 1900 + year
  return new Date(Date.UTC(fullYear, 0, 1) + (day - 1) * 86_400_000)
}

export function tleAge(line1: string, now = Date.now()) {
  const epoch = tleEpoch(line1)
  const hours = Math.round((now - epoch.getTime()) / 360_000) / 10
  return { epoch, hours, stale: hours >= staleAfterHours }
}

export function orbitCategory(line2: string) {
  const { eccentricity, meanMotion } = meanElements(line2)
  const period = 1440 / meanMotion
  if (eccentricity >= 0.25) return 'HEO'
  if (period < 128) return 'LEO'
  if (period >= 1200 && period <= 1700) return 'GEO'
  return 'MEO'
}

function nodalPrecession(inclination: number, eccentricity: number, meanMotion: number) {
  const n = meanMotion * 2 * Math.PI / 86400
  const a = (earthGm / n ** 2) ** (1 / 3)
  const p = a * (1 - eccentricity ** 2)
  const rate = -1.5 * n * earthJ2 * (earthRadiusKm / p) ** 2 * Math.cos(inclination * toRadians)
  return rate / toRadians * 86400
}

const isSunSynchronous = (precession: number) => Math.abs(precession - sunMeanMotionDegPerDay) <= 0.1

export function orbitTags(line2: string): OrbitTag[] {
  const { inclination, eccentricity, meanMotion } = meanElements(line2)
  const tags: OrbitTag[] = []
  if (isSunSynchronous(nodalPrecession(inclination, eccentricity, meanMotion))) tags.push('SSO')
  if (inclination >= 80 && inclination <= 100) tags.push('PO')
  return tags
}

export function objectKind(name: string): 'payload' | 'rocket-body' | 'debris' {
  if (/\bDEB\b|\bDEBRIS\b|\bCOOLANT\b|\bFRAG\b/i.test(name)) return 'debris'
  if (/\bR\/B\b|\bAKM\b|\bPKM\b/i.test(name)) return 'rocket-body'
  return 'payload'
}

function sunRightAscension(at: Date) {
  const days = (at.getTime() - Date.UTC(2000, 0, 1, 12)) / 86_400_000
  const meanLongitude = 280.46 + 0.9856474 * days
  const meanAnomaly = (357.528 + 0.9856003 * days) * toRadians
  const eclipticLongitude = (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * toRadians
  const obliquity = (23.439 - 0.0000004 * days) * toRadians
  const ra = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLongitude), Math.cos(eclipticLongitude)) / toRadians
  return ((ra % 360) + 360) % 360
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits

export function orbitalParameters(record: TleRecord) {
  const { inclination, raan, eccentricity, meanMotion } = meanElements(record.line2)
  const precession = nodalPrecession(inclination, eccentricity, meanMotion)
  const n = meanMotion * 2 * Math.PI / 86400
  const a = (earthGm / n ** 2) ** (1 / 3)
  const ltan = isSunSynchronous(precession)
    ? (((12 + (raan - sunRightAscension(tleEpoch(record.line1))) / 15) % 24) + 24) % 24
    : null
  return {
    inclination_deg: round(inclination, 4),
    eccentricity,
    orbital_period_minutes: round(1440 / meanMotion, 2),
    apogee_altitude_km: round(a * (1 + eccentricity) - earthRadiusKm, 1),
    perigee_altitude_km: round(a * (1 - eccentricity) - earthRadiusKm, 1),
    nodal_precession_deg_per_day: round(precession, 4),
    ltan_hours: ltan == null ? null : round(ltan, 3),
  }
}
