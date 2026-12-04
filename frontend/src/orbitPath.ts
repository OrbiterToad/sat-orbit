import { ArcType, Cartesian3, Color, GeometryInstance, PolylineColorAppearance, PolylineGeometry, Primitive } from 'cesium'

export type OrbitSample = { timestamp: string; ecef_km: number[]; ground_ecef_km: number[] }

export const orbitColors = { past: '#9a69d4', upcoming: '#139cc7' }
const pastColor = Color.fromCssColorString(orbitColors.past)
const upcomingColor = Color.fromCssColorString(orbitColors.upcoming)

export function interpolateOrbitPosition(samples: OrbitSample[], at: Date) {
  const time = at.getTime()
  let right = samples.findIndex((sample) => Date.parse(sample.timestamp) >= time)
  if (right < 0) return null
  if (right === 0) return time === Date.parse(samples[0].timestamp) ? Cartesian3.fromArray(samples[0].ecef_km.map((km) => km * 1000)) : null
  const before = samples[right - 1]
  const after = samples[right]
  const beforeTime = Date.parse(before.timestamp)
  const afterTime = Date.parse(after.timestamp)
  const fraction = (time - beforeTime) / (afterTime - beforeTime)
  if (fraction === 0) return Cartesian3.fromArray(before.ecef_km.map((km) => km * 1000))
  return new Cartesian3(
    (before.ecef_km[0] + (after.ecef_km[0] - before.ecef_km[0]) * fraction) * 1000,
    (before.ecef_km[1] + (after.ecef_km[1] - before.ecef_km[1]) * fraction) * 1000,
    (before.ecef_km[2] + (after.ecef_km[2] - before.ecef_km[2]) * fraction) * 1000,
  )
}

function smoothPositions(samples: OrbitSample[], field: 'ecef_km' | 'ground_ecef_km') {
  const output: Cartesian3[] = []
  const subdivisions = 4
  const component = (index: number, axis: number) => samples[Math.max(0, Math.min(samples.length - 1, index))][field][axis] * 1000
  for (let i = 0; i < samples.length - 1; i++) {
    for (let part = 0; part < subdivisions; part++) {
      const t = part / subdivisions
      const t2 = t * t
      const t3 = t2 * t
      const weights = [-0.5 * t + t2 - 0.5 * t3, 1 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2 * t2 - 1.5 * t3, -0.5 * t2 + 0.5 * t3]
      output.push(new Cartesian3(...[0, 1, 2].map((axis) => weights.reduce((sum, weight, offset) => sum + weight * component(i + offset - 1, axis), 0)) as [number, number, number]))
    }
  }
  const last = samples[samples.length - 1][field]
  output.push(Cartesian3.fromArray(last.map((km) => km * 1000)))
  return output
}

function createDirectionArrow(samples: OrbitSample[], times: number[], current: number) {
  const interval = times[1] - times[0]
  const target = current + Math.max(100_000, interval * 2)
  const index = times.findIndex((time) => time >= target)
  if (index < 1 || index >= samples.length - 1) return null
  const tip = Cartesian3.fromArray(samples[index].ecef_km.map((km) => km * 1000))
  const before = Cartesian3.fromArray(samples[index - 1].ecef_km.map((km) => km * 1000))
  const after = Cartesian3.fromArray(samples[index + 1].ecef_km.map((km) => km * 1000))
  const tangent = Cartesian3.normalize(Cartesian3.subtract(after, before, new Cartesian3()), new Cartesian3())
  const radial = Cartesian3.normalize(tip, new Cartesian3())
  const side = Cartesian3.normalize(Cartesian3.cross(tangent, radial, new Cartesian3()), new Cartesian3())
  const length = 340_000
  const halfWidth = 140_000
  const base = Cartesian3.subtract(tip, Cartesian3.multiplyByScalar(tangent, length, new Cartesian3()), new Cartesian3())
  const left = Cartesian3.add(base, Cartesian3.multiplyByScalar(side, halfWidth, new Cartesian3()), new Cartesian3())
  const right = Cartesian3.subtract(base, Cartesian3.multiplyByScalar(side, halfWidth, new Cartesian3()), new Cartesian3())
  return [left, tip, right]
}

export function trajectoryRequest(at: Date, periodMinutes: number, orbitClass: string) {
  const extended = orbitClass !== 'LEO'
  const predictionMinutes = Math.max(100, Math.ceil(periodMinutes * (extended ? 2 : 1.05)))
  const historyMinutes = Math.min(extended ? 360 : 30, Math.ceil(periodMinutes / 4))
  const minutes = Math.min(4320, predictionMinutes + historyMinutes)
  // Keep the current position on the same sampling grid as the path.
  const maxStepSeconds = orbitClass === 'HEO' ? 150 : extended ? 720 : 120
  const stepSeconds = Math.min(maxStepSeconds, Math.max(10, Math.round(minutes * 60 / 360)))
  const historySteps = Math.floor(historyMinutes * 60 / stepSeconds)
  const start = new Date(at.getTime() - historySteps * stepSeconds * 1000)
  return new URLSearchParams({ at: start.toISOString(), minutes: String(minutes), step_seconds: String(stepSeconds) })
}

export function createOrbitPath(samples: OrbitSample[], at: Date, showGroundTrack: boolean) {
  const times = samples.map((sample) => Date.parse(sample.timestamp))
  const first = times[0]
  const last = times[times.length - 1]
  const fadeDuration = (last - first) * 0.12
  const transitionDuration = Math.max(60_000, (times[1] - first) * 2)
  const current = at.getTime()
  const colors = times.map((time) => {
    const mix = Math.max(0, Math.min(1, (time - current) / transitionDuration + 0.5))
    const opacity = Math.min(1, (time - first) / fadeDuration, (last - time) / fadeDuration)
    const color = Color.lerp(pastColor, upcomingColor, mix, new Color())
    color.alpha = opacity
    return color
  })
  const pathColors = colors.slice(0, -1).flatMap((color, index) => Array.from({ length: 4 }, (_, part) => Color.lerp(color, colors[index + 1], part / 4, new Color())))
  pathColors.push(colors[colors.length - 1])

  const orbit = new GeometryInstance({
    geometry: new PolylineGeometry({
      positions: smoothPositions(samples, 'ecef_km'),
      colors: pathColors,
      colorsPerVertex: true,
      width: 3,
      arcType: ArcType.NONE,
      vertexFormat: PolylineColorAppearance.VERTEX_FORMAT,
    }),
  })
  const geometryInstances = [orbit]
  const arrow = createDirectionArrow(samples, times, current)
  if (arrow) geometryInstances.push(new GeometryInstance({
    geometry: new PolylineGeometry({
      positions: arrow,
      colors: arrow.map(() => upcomingColor.withAlpha(0.68)),
      colorsPerVertex: true,
      width: 2,
      arcType: ArcType.NONE,
      vertexFormat: PolylineColorAppearance.VERTEX_FORMAT,
    }),
  }))
  if (showGroundTrack) {
    geometryInstances.push(new GeometryInstance({
      geometry: new PolylineGeometry({
        positions: smoothPositions(samples, 'ground_ecef_km'),
        colors: pathColors,
        colorsPerVertex: true,
        width: 2,
        arcType: ArcType.GEODESIC,
        vertexFormat: PolylineColorAppearance.VERTEX_FORMAT,
      }),
    }))
  }

  return new Primitive({
    geometryInstances,
    appearance: new PolylineColorAppearance({ translucent: true }),
    asynchronous: false,
    allowPicking: false,
  })
}
