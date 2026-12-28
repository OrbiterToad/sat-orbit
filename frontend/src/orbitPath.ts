import { ArcType, BillboardCollection, Cartesian2, Cartesian3, Color, GeometryInstance, Material, Matrix3, Matrix4, NearFarScalar, PolylineGeometry, PolylineMaterialAppearance, Primitive, SceneMode, SceneTransforms, type Scene } from 'cesium'

export type OrbitSample = { timestamp: string; ecef_km: number[]; ground_ecef_km: number[] }
/**
 * `ring`: playback is too fast for a past/upcoming split (half the upcoming part passes every second), so the
 * track is one revolution drawn as a whole, non-rotating, upcoming-coloured ring.
 */
export type OrbitTrack = { key: string; samples: OrbitSample[]; times: number[]; ring?: boolean }

export const orbitColors = { past: '#cca5f5', upcoming: '#54d7fa' }

/** Earth's rotation rate, rad/s. */
const EARTH_ROTATION = 7.292115e-5

/**
 * Satellites that turn with Earth (geostationary and other 24-hour orbits, mean radius ≥ 30,000 km) hardly move
 * in Earth-fixed coordinates, so their Earth-fixed path is a dot hidden under the marker. Those paths are drawn
 * in a non-rotating frame instead (Earth's rotation undone around the pole), which shows the full ring.
 */
export function turnsWithEarth({ samples }: OrbitTrack) {
  const meanRadius = samples.reduce((sum, { ecef_km: [x, y, z] }) => sum + Math.hypot(x, y, z), 0) / samples.length
  return meanRadius >= 30_000
}

/** Sample `index` (km, Earth-fixed at its own time) turned into the Earth-fixed frame of `time`, in metres. */
function inertialAt({ samples, times }: OrbitTrack, index: number, time: number, result: Cartesian3) {
  const [x, y, z] = samples[index].ecef_km
  const angle = EARTH_ROTATION * (times[index] - time) / 1000
  const cos = Math.cos(angle), sin = Math.sin(angle)
  return Cartesian3.fromElements((x * cos - y * sin) * 1000, (x * sin + y * cos) * 1000, z * 1000, result)
}

/** Turns the frame of `reference` into the Earth-fixed frame of `time`. */
function earthTurnMatrix(reference: number, time: number, result: Matrix4) {
  return Matrix4.fromRotation(Matrix3.fromRotationZ(-EARTH_ROTATION * (time - reference) / 1000), result)
}

export function sampleAtOrAfter(times: number[], time: number) {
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

function smoothPositions(samples: OrbitSample[], field: 'ecef_km' | 'ground_ecef_km', position = (sample: OrbitSample, index: number) => sample[field]) {
  const output: Cartesian3[] = []
  const subdivisions = 4
  const values = samples.map(position)
  const component = (index: number, axis: number) => values[Math.max(0, Math.min(samples.length - 1, index))][axis] * 1000
  for (let i = 0; i < samples.length - 1; i++) {
    for (let part = 0; part < subdivisions; part++) {
      const t = part / subdivisions
      const t2 = t * t
      const t3 = t2 * t
      const weights = [-0.5 * t + t2 - 0.5 * t3, 1 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2 * t2 - 1.5 * t3, -0.5 * t2 + 0.5 * t3]
      output.push(new Cartesian3(...[0, 1, 2].map((axis) => weights.reduce((sum, weight, offset) => sum + weight * component(i + offset - 1, axis), 0)) as [number, number, number]))
    }
  }
  const last = values[values.length - 1]
  output.push(Cartesian3.fromArray(last.map((km) => km * 1000)))
  return output
}

function arrowImage() {
  const image = document.createElement('canvas')
  // Twice the drawn size, so the triangle stays sharp on high-density screens.
  image.width = 56
  image.height = 40
  const context = image.getContext('2d')!
  context.scale(2, 2)
  context.beginPath()
  context.moveTo(3, 2)
  context.lineTo(25, 10)
  context.lineTo(3, 18)
  context.closePath()
  context.fillStyle = orbitColors.upcoming
  context.fill()
  return image
}

/**
 * A filled triangle a little ahead of the object, pointing along its path.
 * `worldAt(index, result)` gives sample `index` in Cesium world metres; the direction is taken over `offset` metres.
 * With `minPixels`, the triangle sits at least that far ahead on screen whatever the zoom. Paths in a moving frame
 * (`moving: true`) are re-placed every frame; Earth-fixed ones only when the sample changes.
 */
export function createPathArrow(scene: Scene, times: number[], worldAt: (index: number, result: Cartesian3) => Cartesian3,
  { leadTime, moving = false, offset = 5_000, minPixels = 0 }: { leadTime: number; moving?: boolean; offset?: number; minPixels?: number }) {
  const collection = new BillboardCollection({ scene })
  const triangle = collection.add({
    image: arrowImage(), position: Cartesian3.ZERO, width: 22, height: 16, show: false,
    color: Color.WHITE,
    scaleByDistance: new NearFarScalar(400_000, 1, 24_000_000, 0.75),
  })
  const point = new Cartesian3()
  const before = new Cartesian3()
  const after = new Cartesian3()
  const windowBefore = new Cartesian2()
  const windowAfter = new Cartesian2()
  const windowNow = new Cartesian2()
  const windowAhead = new Cartesian2()
  const maxSteps = Math.max(2, Math.floor(times.length / 8))
  let lastIndex = -1

  // First sample at least `minPixels` ahead of `time` on screen, so the triangle clears the object's marker.
  const indexOnScreen = (time: number) => {
    const start = sampleAtOrAfter(times, time)
    const now = start < times.length && SceneTransforms.worldToWindowCoordinates(scene, worldAt(start, point), windowNow)
    if (!now) return start + 1
    let index = start + 1
    for (; index < times.length - 1 && index - start < maxSteps; index++) {
      const ahead = SceneTransforms.worldToWindowCoordinates(scene, worldAt(index, point), windowAhead)
      if (!ahead || Cartesian2.distance(ahead, now) >= minPixels) break
    }
    return index
  }

  return {
    collection,
    hide() { triangle.show = false },
    update(time: number) {
      const index = minPixels > 0 ? indexOnScreen(time + leadTime) : sampleAtOrAfter(times, time + leadTime)
      if (index < 1 || index >= times.length - 1 || scene.mode === SceneMode.MORPHING) {
        triangle.show = false
        return
      }
      if (moving || index !== lastIndex) {
        worldAt(index, point)
        triangle.position = point
        for (const [sampleIndex, end] of [[index - 1, before], [index + 1, after]] as const) {
          worldAt(sampleIndex, end)
          const fraction = Math.min(1, offset / Cartesian3.distance(point, end))
          Cartesian3.lerp(point, end, fraction, end)
        }
        lastIndex = index
      }
      const start = SceneTransforms.worldToWindowCoordinates(scene, before, windowBefore)
      const end = SceneTransforms.worldToWindowCoordinates(scene, after, windowAfter)
      const dx = end && start ? end.x - start.x : 0
      const dy = end && start ? end.y - start.y : 0
      triangle.show = Math.hypot(dx, dy) > 0.01 &&
        (scene.mode !== SceneMode.SCENE2D || Math.abs(dx) < scene.canvas.clientWidth / 2)
      if (triangle.show) triangle.rotation = -Math.atan2(dy, dx)
    },
  }
}

export function createDirectionArrow(scene: Scene, track: OrbitTrack) {
  const { samples, times } = track
  const leadTime = Math.max(100_000, (times[1] - times[0]) * 2)
  if (!turnsWithEarth(track)) {
    return createPathArrow(scene, times,
      (index, result) => Cartesian3.fromElements(...samples[index].ecef_km.map((km) => km * 1000) as [number, number, number], result),
      { leadTime })
  }
  // Along the non-rotating ring (see turnsWithEarth), re-placed every frame as Earth turns.
  let now = times[0]
  const arrow = createPathArrow(scene, times, (index, result) => inertialAt(track, index, now, result), { leadTime, moving: true, offset: 50_000 })
  return { ...arrow, update(time: number) { now = time; arrow.update(time) } }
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

/**
 * Where the tracks leave a gap for the selected craft's 3D model: its centre (x, y, from the bottom left) and radius (z)
 * in drawing-buffer pixels, or a radius of 0 for no gap. Every track material reads this same object as it draws.
 */
export const trackGap = new Cartesian3()

/**
 * Past/upcoming track material shared by every path. `st.s` must run 0 → 1 uniformly in time along the line.
 * `current` is the present moment on that 0 → 1 scale; both ends fade out, the past is dashed.
 */
export function createTrackMaterial(dashCount: number, transition: number) {
  const material = new Material({
    fabric: {
      type: 'OrbitTrack',
      uniforms: {
        current: 0,
        dashCount,
        transition,
        pastColor: Color.fromCssColorString(orbitColors.past),
        upcomingColor: Color.fromCssColorString(orbitColors.upcoming),
        edgeFade: 0.12,
        gap: new Cartesian3(),
      },
      source: `
        in float v_polylineAngle;
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material material = czm_getDefaultMaterial(materialInput);
          // Samples and spline subdivisions are uniformly spaced in time.
          float time = materialInput.st.s;
          float upcoming = smoothstep(-transition * 0.5, transition * 0.5, time - current);
          float fade = edgeFade > 0.0 ? min(smoothstep(0.0, edgeFade, time), smoothstep(0.0, edgeFade, 1.0 - time)) : 1.0;
          float phase = fract(time * dashCount);
          float edge = fwidth(time * dashCount);
          float dash = 1.0 - smoothstep(0.55 - edge, 0.55 + edge, phase);
          // Cesium rebuilds the position across the line from gl_FragCoord.w, which some phone GPUs get wrong. The value
          // is then stuck at 0 or far outside 0 to 1, and the dark outline would cover the whole line. Leave it out instead.
          float across = materialInput.st.t;
          float outline = across > -0.5 && across < 1.5 ? smoothstep(0.26, 0.44, abs(across - 0.5)) : 0.0;
          outline *= smoothstep(0.002, 0.01, fwidth(across));
          vec3 color = mix(pastColor.rgb, upcomingColor.rgb, upcoming);
          material.emission = czm_gammaCorrect(mix(color, vec3(0.012, 0.02, 0.04), outline));
          float clear = gap.z > 0.0 ? smoothstep(gap.z * 0.92, gap.z, distance(gl_FragCoord.xy, gap.xy)) : 1.0;
          material.alpha = clear * fade * mix(dash, 1.0, upcoming);
          return material;
        }
      `,
    },
    translucent: true,
  })
  material.uniforms.gap = trackGap
  return material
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

export function createOrbitPath(track: OrbitTrack) {
  const { samples, times } = track
  const first = times[0]
  const inertial = track.ring || turnsWithEarth(track)
  const scratch = new Cartesian3()
  // Non-rotating samples in the Earth-fixed frame of the first sample; turned to the current time in setTime.
  const orbitPosition = inertial
    ? (_: OrbitSample, index: number) => { const p = inertialAt(track, index, first, scratch); return [p.x / 1000, p.y / 1000, p.z / 1000] }
    : (sample: OrbitSample) => sample.ecef_km
  const duration = times[times.length - 1] - first
  // Dashes are laid out along the track itself (not in screen space), so they keep an even
  // spacing while the globe rotates or zooms. About 90 dash periods per orbit circumference.
  let lengthKm = 0
  let radiusSum = 0
  samples.forEach((sample, index) => {
    const [x, y, z] = orbitPosition(sample, index)
    radiusSum += Math.hypot(x, y, z)
    if (index === 0) return
    const [px, py, pz] = orbitPosition(samples[index - 1], index - 1)
    lengthKm += Math.hypot(x - px, y - py, z - pz)
  })
  const spacingKm = Math.max(120, (2 * Math.PI * radiusSum / samples.length) / 90)
  const dashCount = Math.min(600, Math.max(20, Math.round(lengthKm / spacingKm)))
  const material = createTrackMaterial(dashCount, Math.max(60_000, (times[1] - first) * 2) / duration)
  // A fast-playback ring is all upcoming and closes on itself, so it has no split and no faded ends.
  if (track.ring) material.uniforms.edgeFade = 0
  const orbit = polyline(smoothPositions(samples, 'ecef_km', orbitPosition), 4, material)
  return {
    orbit,
    ground: polyline(smoothPositions(samples, 'ground_ecef_km'), 3, material),
    setTime(time: number) {
      material.uniforms.current = track.ring ? -1 : (time - first) / duration
      if (inertial) earthTurnMatrix(first, time, orbit.modelMatrix)
    },
  }
}
