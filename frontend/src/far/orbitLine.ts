import { interpolateHelio, type HelioSeries } from '../deepSpace'

// Sidereal orbital periods (days), matching the backend's planet table.
const PERIOD_DAYS: Record<string, number> = {
  mercury: 87.969, venus: 224.701, earth: 365.256, mars: 686.98, jupiter: 4332.59,
  saturn: 10759.22, uranus: 30688.5, neptune: 60195, pluto: 90560,
  ceres: 1682, makemake: 111_764, eris: 204_170,
}
const DAY = 86_400_000
const HOUR = 3_600_000
/** Around the current time the arc is sampled hourly, so even Mercury's chords stay within ~100 km of its path. */
const FINE_SPAN = 3 * DAY

const longitude = (km: number[]) => Math.atan2(km[1], km[0])
const prograde = (from: number, to: number) => ((to - from) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)

/**
 * A planet's orbit line (heliocentric km) that passes through the planet itself.
 *
 * The full-orbit samples (~360 per orbit) are joined by straight chords that miss the true path by up to
 * ~50,000 km for the outer planets, and one orbit of samples doesn't exactly repeat where the planet is now.
 * So the stretch around `time` is redrawn from the planet's own Horizons samples, hourly close to `time`
 * and at most daily further out, and the rest of the orbit keeps the full-orbit samples.
 */
export function orbitLine(key: string, orbitSamples: number[][], series: HelioSeries | undefined, time: number): number[][] {
  // Horizons returns both ends of the orbit, so the last sample nearly repeats the first; drop it.
  const gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const samples = orbitSamples.length > 3 && gap(orbitSamples[0], orbitSamples[orbitSamples.length - 1]) < 0.5 * gap(orbitSamples[0], orbitSamples[1])
    ? orbitSamples.slice(0, -1) : orbitSamples
  const closed = [...samples, samples[0]]
  const period = PERIOD_DAYS[key]
  if (!series?.times.length || !period || samples.length < 3) return closed
  const reach = Math.min(0.45 * period, 360) * DAY
  const start = Math.max(series.times[0], time - reach)
  const end = Math.min(series.times[series.times.length - 1], time + reach)
  const from = interpolateHelio(series, start)
  const to = interpolateHelio(series, end)
  if (!from || !to || end <= start) return closed

  // Further out, no coarser than the full-orbit samples (Mercury's are ~6 hours apart).
  const coarse = Math.min(DAY, (period * DAY) / 360)
  const arc: number[][] = []
  for (let t = start; t < end; t += Math.abs(t - time) < FINE_SPAN ? HOUR : coarse) {
    const km = interpolateHelio(series, t)
    if (km) arc.push(km)
  }
  arc.push(to)

  // Keep the full-orbit samples outside the arc, starting just after its end and running prograde to its start.
  const arcStart = longitude(from)
  const arcSpan = prograde(arcStart, longitude(to))
  const outside = (km: number[]) => prograde(arcStart, longitude(km)) > arcSpan
  let first = samples.findIndex((km, index) => outside(km) && !outside(samples[(index + samples.length - 1) % samples.length]))
  if (first < 0) return arc
  const rest: number[][] = []
  for (let step = 0; step < samples.length; step++) {
    const km = samples[(first + step) % samples.length]
    if (!outside(km)) break
    rest.push(km)
  }
  return [...rest, ...arc, rest[0] ?? arc[0]]
}
