import { ArcType, Cartesian3, Color, GeometryInstance, Material, PolylineGeometry, PolylineMaterialAppearance, Primitive } from 'cesium'

export type OrbitSample = { timestamp: string; ecef_km: number[]; ground_ecef_km: number[] }
export type OrbitTrack = { key: string; samples: OrbitSample[]; times: number[] }

export const orbitColors = { past: '#cca5f5', upcoming: '#54d7fa' }

function sampleAtOrAfter(times: number[], time: number) {
  let low = 0
  let high = times.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (times[middle] < time) low = middle + 1
    else high = middle
  }
  return low
}

export function interpolateOrbitPosition({ samples, times }: OrbitTrack, time: number, result: Cartesian3) {
  if (time < times[0] || time > times[times.length - 1]) return null
  const right = Math.max(1, sampleAtOrAfter(times, time))
  const before = samples[right - 1].ecef_km
  const after = samples[right].ecef_km
  const beforeTime = times[right - 1]
  const afterTime = times[right]
  const fraction = (time - beforeTime) / (afterTime - beforeTime)
  return Cartesian3.fromElements(
    (before[0] + (after[0] - before[0]) * fraction) * 1000,
    (before[1] + (after[1] - before[1]) * fraction) * 1000,
    (before[2] + (after[2] - before[2]) * fraction) * 1000,
    result,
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

export function directionArrowIndex(times: number[], current: number) {
  const interval = times[1] - times[0]
  const target = current + Math.max(100_000, interval * 2)
  const index = sampleAtOrAfter(times, target)
  return index >= 1 && index < times.length - 1 ? index : null
}

export function createDirectionArrow(samples: OrbitSample[], index: number) {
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
  return polyline([left, tip, right], 3, Material.fromType('PolylineOutline', {
    color: Color.fromCssColorString(orbitColors.upcoming),
    outlineColor: Color.fromCssColorString('#111825'),
    outlineWidth: 1,
  }))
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

function polyline(positions: Cartesian3[], width: number, material: Material) {
  return new Primitive({
    geometryInstances: new GeometryInstance({
      geometry: new PolylineGeometry({
        positions, width, arcType: ArcType.NONE,
        vertexFormat: PolylineMaterialAppearance.VERTEX_FORMAT,
      }),
    }),
    appearance: new PolylineMaterialAppearance({ material }),
    asynchronous: false,
    allowPicking: false,
  })
}

export function createOrbitPath({ samples, times }: OrbitTrack) {
  const first = times[0]
  const duration = times[times.length - 1] - first
  const material = new Material({
    fabric: {
      type: 'OrbitTrack',
      uniforms: {
        current: 0,
        transition: Math.max(60_000, (times[1] - first) * 2) / duration,
        pastColor: Color.fromCssColorString(orbitColors.past),
        upcomingColor: Color.fromCssColorString(orbitColors.upcoming),
      },
      source: `
        in float v_polylineAngle;
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material material = czm_getDefaultMaterial(materialInput);
          // Samples and spline subdivisions are uniformly spaced in time.
          float time = materialInput.st.s;
          float upcoming = smoothstep(-transition * 0.5, transition * 0.5, time - current);
          float fade = min(smoothstep(0.0, 0.12, time), smoothstep(0.0, 0.12, 1.0 - time));
          float alongLine = dot(gl_FragCoord.xy, vec2(cos(v_polylineAngle), sin(v_polylineAngle))) / czm_pixelRatio;
          float dash = 1.0 - smoothstep(7.0, 8.0, mod(alongLine, 13.0));
          float outline = smoothstep(0.26, 0.44, abs(materialInput.st.t - 0.5));
          vec3 color = mix(pastColor.rgb, upcomingColor.rgb, upcoming);
          material.emission = czm_gammaCorrect(mix(color, vec3(0.012, 0.02, 0.04), outline));
          material.alpha = fade * mix(dash, 1.0, upcoming);
          return material;
        }
      `,
    },
    translucent: true,
  })
  return {
    orbit: polyline(smoothPositions(samples, 'ecef_km'), 4, material),
    ground: polyline(smoothPositions(samples, 'ground_ecef_km'), 3, material),
    setTime(time: number) { material.uniforms.current = (time - first) / duration },
  }
}
