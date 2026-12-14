import { eciToEcf, eciToGeodetic, geodeticToEcf, gstime, propagate, twoline2satrec, type SatRec } from 'satellite.js'
import type { Position } from '../api'
import type { OrbitSample } from '../orbitPath'
import { noradId, orbitalParameters, orbitCategory, orbitTags, tleAge, type TleRecord } from './elements'

// The backend uses astropy's full TEME→ITRS conversion; satellite.js rotates by GMST only. The difference
// (polar motion and the equation of the equinoxes) is tens of metres, far below what the globe can show.

const satrecs = new Map<string, SatRec>()
function satrecFor(record: TleRecord) {
  const key = record.line1 + record.line2
  let satrec = satrecs.get(key)
  if (!satrec) {
    satrec = twoline2satrec(record.line1, record.line2)
    satrecs.set(key, satrec)
  }
  return satrec
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits

function sampleAt(satrec: SatRec, at: Date) {
  const state = propagate(satrec, at)
  if (!state) return null
  const gmst = gstime(at)
  const ecef = eciToEcf(state.position, gmst)
  const geodetic = eciToGeodetic(state.position, gmst)
  // The ground track floats 10 km above the surface, like the backend's, so it isn't hidden by terrain.
  const ground = geodeticToEcf({ ...geodetic, height: 10 })
  const { x, y, z } = state.velocity
  return {
    timestamp: at.toISOString(),
    latitude: round(geodetic.latitude * 180 / Math.PI, 5),
    longitude: round(geodetic.longitude * 180 / Math.PI, 5),
    altitude_km: round(geodetic.height, 2),
    velocity_km_s: round(Math.hypot(x, y, z), 4),
    ecef_km: [ecef.x, ecef.y, ecef.z].map((value) => round(value, 3)),
    ground_ecef_km: [ground.x, ground.y, ground.z].map((value) => round(value, 3)),
  }
}

export const browserSource = 'Calculated in your browser from cached CelesTrak data; SGP4 prediction'

/** The same shape as the backend's /position response, computed locally. */
export function browserPosition(record: TleRecord, at: Date): Position | null {
  const sample = sampleAt(satrecFor(record), at)
  if (!sample) return null
  const age = tleAge(record.line1)
  return {
    satellite_id: noradId(record.line1),
    name: record.name.trim(),
    category: orbitCategory(record.line2),
    orbit_tags: orbitTags(record.line2),
    tle_epoch: age.epoch.toISOString(),
    tle_age_hours: age.hours,
    tle_stale: age.stale,
    is_demo: record.is_demo ?? false,
    orbital_parameters: orbitalParameters(record),
    source: record.is_demo ? 'SatNOGS sample TLE; SGP4 prediction in your browser' : browserSource,
    ...sample,
  }
}

/** The same samples as the backend's /orbit response, computed locally. */
export function browserOrbit(record: TleRecord, start: Date, minutes: number, stepSeconds: number): OrbitSample[] | null {
  const satrec = satrecFor(record)
  const samples: OrbitSample[] = []
  for (let offset = 0; offset <= minutes * 60; offset += stepSeconds) {
    const sample = sampleAt(satrec, new Date(start.getTime() + offset * 1000))
    if (!sample) return null
    samples.push(sample)
  }
  return samples
}
