import { useId } from 'react'

export type SkyPoint = { time: string; azimuth_deg: number; elevation_deg: number }

const SIZE = 104
const CENTER = SIZE / 2
const RADIUS = 40
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']

export function compassDirection(azimuth: number) {
  return COMPASS[Math.round((((azimuth % 360) + 360) % 360) / 22.5) % 16]
}

/** "NNW (340°)": the compass direction, then the azimuth. */
export const formatDirection = (azimuth: number) => `${compassDirection(azimuth)} (${Math.round(azimuth) % 360}°)`

// Polar sky view: the horizon is the outer ring, straight up is the centre,
// north is at the top and east on the right, like a compass held flat.
function project(azimuth: number, elevation: number) {
  const radius = RADIUS * (90 - Math.max(0, Math.min(90, elevation))) / 90
  const angle = azimuth * Math.PI / 180
  return { x: CENTER + radius * Math.sin(angle), y: CENTER - radius * Math.cos(angle) }
}

function positionAt(path: SkyPoint[], at: number) {
  for (let index = 1; index < path.length; index += 1) {
    const before = path[index - 1]
    const after = path[index]
    const start = Date.parse(before.time)
    const end = Date.parse(after.time)
    if (at < start || at > end) continue
    const fraction = end === start ? 0 : (at - start) / (end - start)
    const turn = ((after.azimuth_deg - before.azimuth_deg + 540) % 360) - 180
    return project(before.azimuth_deg + turn * fraction, before.elevation_deg + (after.elevation_deg - before.elevation_deg) * fraction)
  }
  return null
}

export function describeSkyPath(path: SkyPoint[], peakElevation: number, peakAzimuth: number, sets: boolean, alreadyUp = false) {
  const first = path[0]
  const last = path[path.length - 1]
  const parts = [
    `${alreadyUp ? 'Already up' : 'Rises'} in the ${formatDirection(first.azimuth_deg)}`,
    `peaks ${Math.round(peakElevation)}° up in the ${compassDirection(peakAzimuth)}`,
  ]
  if (sets) parts.push(`sets in the ${formatDirection(last.azimuth_deg)}`)
  return parts.join(', ')
}

export function PassSkyChart({ path, peakElevation, peakAzimuth, sets, alreadyUp, at }: {
  path: SkyPoint[]
  peakElevation: number
  peakAzimuth: number
  sets: boolean
  alreadyUp?: boolean
  at: number
}) {
  const arrowId = useId()
  if (path.length < 2) return null
  const points = path.map((point) => project(point.azimuth_deg, point.elevation_deg))
  const rise = points[0]
  const peak = project(peakAzimuth, peakElevation)
  const current = positionAt(path, at)
  const label = describeSkyPath(path, peakElevation, peakAzimuth, sets, alreadyUp)

  return <figure className="pass-sky" aria-label="Where to look">
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" className="pass-sky-arrow"/>
        </marker>
      </defs>
      <circle cx={CENTER} cy={CENTER} r={RADIUS} className="pass-sky-horizon"/>
      <circle cx={CENTER} cy={CENTER} r={RADIUS * 2 / 3} className="pass-sky-ring"/>
      <circle cx={CENTER} cy={CENTER} r={RADIUS / 3} className="pass-sky-ring"/>
      <path d={`M${CENTER} ${CENTER - RADIUS}V${CENTER + RADIUS}M${CENTER - RADIUS} ${CENTER}H${CENTER + RADIUS}`} className="pass-sky-ring"/>
      <text x={CENTER} y={CENTER - RADIUS - 3} textAnchor="middle" className="pass-sky-north">N</text>
      <text x={CENTER + RADIUS + 4} y={CENTER + 3} textAnchor="start">E</text>
      <text x={CENTER} y={CENTER + RADIUS + 9} textAnchor="middle">S</text>
      <text x={CENTER - RADIUS - 4} y={CENTER + 3} textAnchor="end">W</text>
      <polyline points={points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} className="pass-sky-path" markerEnd={`url(#${arrowId})`}/>
      <circle cx={rise.x} cy={rise.y} r="2.6" className="pass-sky-rise"/>
      <circle cx={peak.x} cy={peak.y} r="2" className="pass-sky-peak"/>
      {current && <circle cx={current.x} cy={current.y} r="3.4" className="pass-sky-now"/>}
    </svg>
    <figcaption><b>Where to look</b>{label}.{current && <span className="pass-sky-live"> Up now: look for the bright dot.</span>}</figcaption>
  </figure>
}
