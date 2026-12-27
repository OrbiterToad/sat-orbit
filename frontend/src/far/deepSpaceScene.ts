import { sceneSelectedColor } from '../theme/theme'
import {
  Cartesian2, Cartesian3, Color, LabelCollection, LabelStyle, Material, Matrix3, Matrix4,
  NearFarScalar, PointPrimitiveCollection,
  type Label, type PointPrimitive, type Polyline, type Scene,
} from 'cesium'
import { createFarPath, type FarPath } from '../farPath'
import { MovingLines } from './movingLines'
import type { CraftPose } from '../closeup/craftPose'
import { MOON_SYSTEMS, PLANET_BODIES, PlanetBodies, bodyFixedToEcliptic, bodyInSentence, planetViewRange } from './planetBodies'
import { orbitLine } from './orbitLine'
import { siteBodyFixed, siteById } from './surfaceSites'
import type { CameraFrame } from '../lagrange'
import {
  AU_KM, inertialFrame, interpolateHelio, interpolateVelocity,
  type DeepSpacecraft, type HelioSeries, type LocalOrbit,
} from '../deepSpace'

// The Sun-centred view's Cesium scene. Loaded on demand (see far/farScenes.ts), so the first visit
// to the Earth view doesn't download or parse it.

// Cesium compares against point.position before uploading changes. Never mutate it in place.
const scratchMarker = new Cartesian3()
const scratchPlanet = new Cartesian3()
const scratchTranslation = new Matrix4()
const scratchInverse = new Matrix4()
const scratchCenter = new Cartesian3()
const scratchCraft = new Cartesian3()
const scratchDirection = new Cartesian3()
const scratchOffset = new Cartesian3()
const kmToCartesian = (km: number[], result = new Cartesian3()) => Cartesian3.fromElements(km[0] * 1000, km[1] * 1000, km[2] * 1000, result)

const planetColors: Record<string, string> = {
  mercury: '#b9b1a6', venus: '#e8cf9a', earth: '#6fb7ff', moon: '#d3d6db', mars: '#e08a6a', jupiter: '#d9b48c',
  saturn: '#e6d29a', titan: '#d8a85e', uranus: '#9fe0e6', neptune: '#7d9cf0', pluto: '#c4b4a4',
  phobos: '#b8a898', deimos: '#c9b8a2',
  io: '#e6d27a', europa: '#e8dcc4', ganymede: '#c9bba6', callisto: '#a89a88',
  mimas: '#d6d6d6', enceladus: '#f2f6fa', tethys: '#e2e0da', dione: '#dcdad4', rhea: '#d2cec6', iapetus: '#bfae96',
  ceres: '#a9a6a0', makemake: '#d0a48a', eris: '#dfe3e8', charon: '#b0aaa4',
}
// GM (km³/s²) of the planets whose moons are drawn, for the moons' orbit rings. Charon is an eighth of Pluto's mass,
// so its orbit around Pluto follows from the two together.
const MOON_SYSTEM_GM: Record<string, number> = { mars: 42_828.4, jupiter: 126_686_531.9, saturn: 37_931_206.2, pluto: 975.5 }
const MOON_RING_STEP_MS = 3_600_000
const innerPlanets = new Set(['mercury', 'venus', 'earth', 'mars'])
const colors = {
  // Follows the colour theme; read when the markers are built.
  get selected() { return Color.fromCssColorString(sceneSelectedColor()) },
  spacecraft: Color.fromCssColorString('#9fc4e8'),
  sun: Color.fromCssColorString('#ffd36b'),
  outline: Color.fromCssColorString('#071018'),
}
const labelFont = '500 13px DM Sans, sans-serif'
// Planet orbits fade in with the camera's distance from Earth (metres): inner from ~0.05 AU, outer from ~0.5 AU.
const innerFade = [0.03 * AU_KM * 1000, 0.08 * AU_KM * 1000]
// The Moon's dot, name and orbit around Earth fade out as the camera leaves the Earth–Moon system (metres from Earth).
const moonFade = [4e9, 1.2e10]
const MOON_ORBIT_HALF_SPAN_MS = 14 * 86_400_000
const MOON_ORBIT_STEP_MS = 3 * 3_600_000
const outerFade = [0.3 * AU_KM * 1000, 0.8 * AU_KM * 1000]
const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

type DeepSceneData = {
  list: DeepSpacecraft[]
  trajectories: Map<number, HelioSeries>
  planets: Record<string, { name: string; series: HelioSeries }>
  orbits: Record<string, { name: string; positions_km: number[][] }>
  selectedId: number | null
  /** Trajectories of the catalogue's other free-flying probes, drawn as faint dots. */
  others?: Map<number, HelioSeries>
  /** Fine planet-centred samples for the selected spacecraft, when it orbits a planet. */
  local: LocalOrbit | null
  /** The planet the selected spacecraft orbits or stands on, if any. */
  orbiterPlanet: string | null
  /** The moons of the planet being visited, relative to their planet, for their orbit rings (null until loaded). */
  moons?: Record<string, { planet: string; series: HelioSeries }> | null
  showPlanetOrbits: boolean
}

/** Farthest a name is drawn from the camera (metres). */
const NAME_REACH = 2e10

/** Smallest angular radius (radians, about 4 pixels) at which a globe hides the dots and names behind it. */
const MIN_HIDING_ANGLE = 0.005
const EARTH_RADII = [6378.137, 6356.752]

/** A globe as seen from the camera (m), with space stretched along its `pole` so that its flattened shape is a sphere. */
type Globe = { key: string; center: Cartesian3; radius: number; pole: Cartesian3 | null; stretch: number }

const scratchStretch = new Cartesian3()
const scratchSight = new Cartesian3()

/** Stretches an offset from the camera along the globe's pole, which turns the flattened globe into a sphere. */
function unflatten({ pole, stretch }: Globe, offset: Cartesian3, result: Cartesian3) {
  if (!pole) return Cartesian3.clone(offset, result)
  return Cartesian3.add(offset, Cartesian3.multiplyByScalar(pole, Cartesian3.dot(offset, pole) * stretch, scratchStretch), result)
}

/** Whether the globe covers the point at `offset` from the camera. */
function hides(globe: Globe, offset: Cartesian3) {
  const sight = unflatten(globe, offset, scratchSight)
  const distance = Cartesian3.magnitude(sight)
  const reach = Cartesian3.magnitude(globe.center)
  if (distance <= reach) return false
  const along = Cartesian3.dot(globe.center, sight) / distance
  return along > 0 && reach * reach - along * along < globe.radius * globe.radius
}

/**
 * Sun, planets, planetary orbits and deep-space spacecraft in heliocentric ecliptic coordinates.
 * Geometry stays in heliocentric metres; one model matrix per frame places it in Cesium's world.
 * Cesium renders relative to the eye in model space, which keeps 10¹³ m coordinates stable.
 */
export class DeepSpaceScene {
  private readonly lines = new MovingLines()
  /** The selected planet orbiter's path, in planet-centred metres, carried along with its planet. */
  private readonly localLines = new MovingLines()
  private readonly localMatrix = new Matrix4()
  private localOrbit: LocalOrbit | null = null
  private localPath: { path: FarPath; center: number } | null = null
  private readonly markers = new PointPrimitiveCollection()
  private readonly labels = new LabelCollection()
  private readonly frame: CameraFrame = { rotation: new Matrix3(), origin: new Cartesian3() }
  private readonly modelMatrix = new Matrix4()
  private data: DeepSceneData = { list: [], trajectories: new Map(), planets: {}, orbits: {}, selectedId: null, local: null, orbiterPlanet: null, showPlanetOrbits: true }
  private orbitLines: { key: string; line: Polyline; color: Color; samples: number[][]; builtAt: number | null }[] = []
  private moving: { series: HelioSeries; point: PointPrimitive; label: Label }[] = []
  private planetMarkers: { key: string; point: PointPrimitive; label: Label; color: Color }[] = []
  private readonly bodies: PlanetBodies
  /** The Moon's path around Earth over about one orbit, in Earth-centred metres, carried along with Earth. */
  private readonly moonLines = new MovingLines()
  private readonly moonMatrix = new Matrix4()
  private moonOrbit: { line: Polyline; builtAt: number } | null = null
  /** Orbit rings of the moons of Mars, Jupiter, Saturn and Pluto, one collection per planet, carried along with it. */
  private readonly moonRings = new Map<string, { lines: MovingLines; matrix: Matrix4; rings: Map<string, Polyline>; builtAt: number | null }>()
  private nearMoons: string | null = null
  private selectedPath: { path: FarPath; series: HelioSeries } | null = null
  private dots: { id: number; series: HelioSeries; point: PointPrimitive; label: Label }[] = []
  private hovered: number | null = null

  constructor(private readonly scene: Scene) {
    for (const planet of MOON_SYSTEMS) this.moonRings.set(planet, { lines: new MovingLines(), matrix: new Matrix4(), rings: new Map(), builtAt: null })
    for (const collection of [this.lines, this.localLines, this.moonLines, ...this.ringCollections(), this.markers, this.labels]) {
      collection.show = false
      scene.primitives.add(collection)
    }
    this.bodies = new PlanetBodies(scene)
  }

  /**
   * While the selected craft's 3D model shows: fast playback can outrun an orbiter's fine samples, and it then keeps
   * its last place around the planet until the next ones load, rather than being put at the planet (see positionOf).
   */
  closeUp = false

  set show(value: boolean) {
    this.lines.show = this.localLines.show = this.moonLines.show = this.markers.show = this.labels.show = value
    for (const collection of this.ringCollections()) collection.show = value
    this.bodies.show = value
    if (this.selectedPath) this.selectedPath.path.show = value
    if (this.localPath) this.localPath.path.show = value
  }

  setData(data: DeepSceneData) {
    this.data = data
    this.lines.removeAll()
    this.markers.removeAll()
    this.labels.removeAll()
    this.orbitLines = []
    this.moving = []
    this.planetMarkers = []
    this.dots = []
    this.selectedPath?.path.destroy()
    this.selectedPath = null
    this.localPath?.path.destroy()
    this.localPath = null
    this.localLines.removeAll()
    this.moonLines.removeAll()
    this.moonOrbit = null
    for (const system of this.moonRings.values()) {
      system.lines.removeAll()
      system.rings.clear()
      system.builtAt = null
    }
    this.localOrbit = data.local && data.local.id === data.selectedId ? data.local : null
    const label = (text: string, position: Cartesian3, color: Color, id?: unknown) => this.labels.add({
      text, position, id, font: labelFont, fillColor: color, outlineColor: colors.outline, outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, -10), disableDepthTestDistance: Number.POSITIVE_INFINITY,
    })
    const point = (position: Cartesian3, color: Color, pixelSize: number, id?: unknown) => this.markers.add({
      id, position, pixelSize, color, outlineColor: colors.outline, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY,
    })

    // The Sun's dot gives way to its glowing globe up close, like the planets (see update).
    this.planetMarkers.push({
      key: 'sun', color: colors.sun,
      point: point(Cartesian3.ZERO, colors.sun, 12, { planet: 'sun' }),
      label: label('Sun', Cartesian3.ZERO, colors.sun, { planet: 'sun' }),
    })

    if (data.showPlanetOrbits) {
      for (const [key, orbit] of Object.entries(data.orbits)) {
        const color = Color.fromCssColorString(planetColors[key] ?? '#9aa7b5')
        const positions = [...orbit.positions_km, orbit.positions_km[0]].map((km) => kmToCartesian(km))
        const line = this.lines.add({ positions, width: 1, material: Material.fromType('Color', { color: color.withAlpha(0) }) })
        this.orbitLines.push({ key, color, line, samples: orbit.positions_km, builtAt: null })
      }
    }
    for (const [key, planet] of Object.entries(data.planets)) {
      const color = Color.fromCssColorString(planetColors[key] ?? '#9aa7b5')
      const start = planet.series.positions[0]
      if (!start) continue
      const marker = point(kmToCartesian(start), color, 7, { planet: key })
      const name = label(planet.name, kmToCartesian(start), color, { planet: key })
      this.moving.push({ series: planet.series, point: marker, label: name })
      this.planetMarkers.push({ key, point: marker, label: name, color })
    }
    // Only the selected spacecraft is drawn; the others would clutter the view.
    for (const spacecraft of data.list.filter((item) => item.id === data.selectedId)) {
      const series = data.trajectories.get(spacecraft.id)
      if (!series?.positions.length) continue
      const selected = spacecraft.id === data.selectedId
      const id = { deepId: spacecraft.id }
      // A planet orbiter's path is drawn around its planet instead, from the fine local samples (see update).
      // Rovers and landers have no path: they sit still on the turning planet.
      if (selected && (this.localOrbit || spacecraft.surface || data.orbiterPlanet)) continue
      if (selected) {
        const path = createFarPath(this.scene, this.lines, series.times, (time) => interpolateHelio(series, time), this.modelMatrix)
        path.show = this.lines.show
        this.selectedPath = { path, series }
      } else {
        this.lines.add({ positions: series.positions.map((km) => kmToCartesian(km)), width: 1, material: Material.fromType('Color', { color: colors.spacecraft.withAlpha(0.14) }) })
      }
      // The selected spacecraft uses the same on-screen satellite icon as Earth satellites (see selectedWorldPosition).
      if (selected) continue
      const marker = point(kmToCartesian(series.positions[0]), selected ? colors.selected : colors.spacecraft, selected ? 11 : 6, id)
      const name = label(spacecraft.name, marker.position, selected ? colors.selected : colors.spacecraft, id)
      // Spacecraft at a planet crowd its label; fade them out unless the camera is close.
      if (!selected && spacecraft.classification.startsWith('planet-orbiter:')) name.translucencyByDistance = new NearFarScalar(2e10, 1, 1e11, 0)
      this.moving.push({ series, point: marker, label: name })
    }
    // The catalogue's other spacecraft, when "Catalogue as dots" is on: small faint dots, named on hover.
    for (const [craftId, series] of data.others ?? []) {
      if (craftId === data.selectedId || !series.positions.length) continue
      const name = data.list.find((item) => item.id === craftId)?.name
      if (!name) continue
      const id = { deepId: craftId }
      const start = kmToCartesian(series.positions[0])
      this.dots.push({
        id: craftId, series,
        point: this.markers.add({ id, position: start, pixelSize: 4, color: colors.spacecraft.withAlpha(0.5), disableDepthTestDistance: Number.POSITIVE_INFINITY }),
        label: label(name, start, colors.spacecraft.withAlpha(0.9), id),
      })
    }
    this.scene.requestRender()
  }

  /** Names one catalogue dot (the one under the pointer), or none. */
  hover(id: number | null) {
    if (id === this.hovered) return
    this.hovered = id
    this.scene.requestRender()
  }

  /** Earth's heliocentric position (km) at `time`, from the loaded planet samples. */
  earthAt(time: number) {
    return this.planetAt('earth', time)
  }

  /** Compute the inertial frame for `time`; null until Earth's ephemeris is loaded. */
  frameAt(time: number): CameraFrame | null {
    const earth = this.earthAt(time)
    return earth ? inertialFrame(time, earth, this.frame) : null
  }

  update(time: number, cameraDistance: number) {
    const frame = this.frameAt(time)
    if (!frame) return
    Matrix4.fromRotationTranslation(frame.rotation, frame.origin, this.modelMatrix)
    this.lines.modelMatrix = this.markers.modelMatrix = this.labels.modelMatrix = this.modelMatrix
    const inner = smoothstep(innerFade[0], innerFade[1], cameraDistance)
    const outer = smoothstep(outerFade[0], outerFade[1], cameraDistance)
    // Close up, each planet's dot hands over to its 3D globe.
    const positions = Object.fromEntries(this.planetMarkers.map(({ key }) => [key, this.planetAt(key, time)]))
    const radii = this.bodies.update(time, frame.rotation, frame.origin, positions)
    for (const orbit of this.orbitLines) {
      const { key, line, color } = orbit
      // Redraw the stretch near the planet from its own samples (see orbitLine) as the time moves on.
      if (orbit.builtAt === null || Math.abs(time - orbit.builtAt) > 86_400_000) {
        line.positions = orbitLine(key, orbit.samples, this.data.planets[key]?.series, time).map((km) => kmToCartesian(km))
        orbit.builtAt = time
      }
      // Very close up the hourly line still shows its corners, and the globe says where the planet is.
      const near = 1 - smoothstep(30, 80, radii[key] ?? 0)
      const alpha = (innerPlanets.has(key) ? inner : outer) * 0.45 * near
      line.show = alpha > 0.01
      line.material.uniforms.color = color.withAlpha(alpha)
    }
    for (const marker of this.moving) {
      const position = interpolateHelio(marker.series, time)
      marker.point.show = marker.label.show = Boolean(position)
      if (!position) continue
      marker.point.position = kmToCartesian(position, scratchMarker)
      marker.label.position = marker.point.position
    }
    for (const dot of this.dots) {
      const position = interpolateHelio(dot.series, time)
      dot.point.show = Boolean(position)
      dot.label.show = Boolean(position) && dot.id === this.hovered
      if (!position) continue
      dot.point.position = kmToCartesian(position, scratchMarker)
      dot.label.position = dot.point.position
    }
    this.selectedPath?.path.update(time)
    this.updateLocalPath(time)
    // Next to a craft's 3D model, the path's own arrow would only be in the way.
    for (const drawn of [this.selectedPath, this.localPath]) if (drawn) drawn.path.show = this.lines.show && !this.closeUp
    const moonAlpha = 1 - smoothstep(moonFade[0], moonFade[1], cameraDistance)
    this.updateMoonOrbit(time, moonAlpha * (1 - smoothstep(30, 80, radii.moon ?? 0)))
    this.updateMoonRings(time, radii)
    this.nearMoons = MOON_SYSTEMS.find((key) => (radii[key] ?? 0) > 1.5) ?? null
    for (const { key, point, label, color } of this.planetMarkers) {
      const radius = radii[key] ?? 0
      // The dot gives way to the globe as it grows past a few pixels; the label once the globe fills the view.
      // The Moon's dot and name would sit on Earth's from afar, so they fade out with distance.
      // Any other moon would sit on its planet's until the camera is near that planet.
      const parent = PLANET_BODIES[key]?.parent
      const far = key === 'moon' ? moonAlpha : parent ? smoothstep(3, 10, radii[parent] ?? 0) : 1
      // The Sun never moves, so nothing else turns its dot and name back on.
      if (key === 'sun') point.show = label.show = true
      const dot = (1 - smoothstep(2, 5, radius)) * far
      const name = (1 - smoothstep(30, 60, radius)) * far
      point.show = point.show && dot > 0.01
      label.show = label.show && name > 0.01
      point.color = color.withAlpha(dot)
      point.outlineColor = colors.outline.withAlpha(dot)
      label.fillColor = color.withAlpha(name)
      label.outlineColor = colors.outline.withAlpha(name)
    }
    this.placeNames(time)
  }

  /**
   * Dots and names draw over everything, so the ones behind a globe are left out by hand.
   * Names go with their dots, but only so far out: beyond about 1 AU Cesium garbles the text, so a farther name is
   * drawn nearer along the same line of sight, where it looks the same.
   */
  private placeNames(time: number) {
    const camera = Matrix4.multiplyByPoint(Matrix4.inverseTransformation(this.modelMatrix, scratchInverse), this.scene.camera.positionWC, scratchCraft)
    const globes = this.globesSeenFrom(camera, time)
    const place = (point: PointPrimitive, label: Label, key?: string) => {
      const offset = Cartesian3.subtract(point.position, camera, scratchOffset)
      if (point.show || label.show) {
        if (globes.some((globe) => globe.key !== key && hides(globe, offset))) point.show = label.show = false
      }
      const distance = Cartesian3.magnitude(offset)
      label.position = distance > NAME_REACH
        ? Cartesian3.add(camera, Cartesian3.multiplyByScalar(offset, NAME_REACH / distance, offset), offset) : point.position
    }
    for (const { key, point, label } of this.planetMarkers) place(point, label, key)
    for (const { point, label } of this.dots) place(point, label)
  }

  /** The Sun, planets and moons that look large enough from `camera` (heliocentric m) to hide something behind them. */
  private globesSeenFrom(camera: Cartesian3, time: number) {
    const globes: Globe[] = []
    for (const { key } of this.planetMarkers) {
      const km = this.planetAt(key, time)
      // Earth is the Cesium globe, not one of the planet bodies.
      const radii = key === 'earth' ? EARTH_RADII : PLANET_BODIES[key]?.radii
      if (!km || !radii) continue
      const center = kmToCartesian(km)
      Cartesian3.subtract(center, camera, center)
      if (radii[0] * 1000 < MIN_HIDING_ANGLE * Cartesian3.magnitude(center)) continue
      const pole = bodyFixedToEcliptic(key, time, [0, 0, 1])
      const globe = { key, center, radius: radii[0] * 1000, pole: pole && Cartesian3.fromArray(pole), stretch: radii[0] / radii[1] - 1 }
      unflatten(globe, center, center)
      globes.push(globe)
    }
    return globes
  }

  /** The planet with moons that is more than a few pixels across, so its moons are worth loading, or null. */
  get nearMoonSystem() {
    return this.nearMoons
  }

  private ringCollections() {
    return [...this.moonRings.values()].map((system) => system.lines)
  }

  /**
   * Each moon's orbit around its planet: the ellipse of its current orbital elements, from its planet-centred
   * state, moved with the planet. Shown once the camera is near the planet, faded out close to the moon itself.
   */
  private updateMoonRings(time: number, radii: Record<string, number>) {
    const moons = this.data.moons
    for (const [planet, system] of this.moonRings) {
      const center = this.planetAt(planet, time)
      const alpha = smoothstep(3, 10, radii[planet] ?? 0)
      if (!moons || !center || alpha <= 0.01 || !this.data.showPlanetOrbits) {
        system.lines.show = false
        continue
      }
      system.lines.show = this.lines.show
      Matrix4.multiply(this.modelMatrix, Matrix4.fromTranslation(kmToCartesian(center, scratchPlanet), scratchTranslation), system.matrix)
      system.lines.modelMatrix = system.matrix
      const rebuild = system.builtAt === null || Math.abs(time - system.builtAt) > MOON_RING_STEP_MS
      for (const [key, moon] of Object.entries(moons)) {
        if (moon.planet !== planet) continue
        let ring = system.rings.get(key)
        if (rebuild || !ring) {
          const r = interpolateHelio(moon.series, time)
          const v = interpolateVelocity(moon.series, time)
          const positions = (r && v ? keplerEllipse(r, v, MOON_SYSTEM_GM[planet]) : null)?.map((km) => kmToCartesian(km)) ?? null
          if (!positions) {
            if (ring) ring.show = false
            continue
          }
          if (ring) ring.positions = positions
          else {
            ring = system.lines.add({ positions, width: 1, material: Material.fromType('Color', { color: Color.WHITE }) })
            system.rings.set(key, ring)
          }
        }
        const near = 1 - smoothstep(30, 80, radii[key] ?? 0)
        ring.show = true
        ring.material.uniforms.color = Color.fromCssColorString(planetColors[key] ?? '#9aa7b5').withAlpha(0.4 * alpha * near)
      }
      if (rebuild) system.builtAt = time
    }
  }

  /** A planet's heliocentric position (km) at `time`, from the loaded planet samples. */
  planetAt(key: string, time: number) {
    if (key === 'sun') return [0, 0, 0]
    const planet = this.data.planets[key]
    return planet ? interpolateHelio(planet.series, time) : null
  }

  /**
   * The Moon's orbit around Earth: its Earth-centred positions from 14 days back to 14 days ahead, moved with
   * Earth. Redrawn every few hours of simulation time, since the orbit itself slowly turns.
   */
  private updateMoonOrbit(time: number, alpha: number) {
    const moon = this.data.planets.moon?.series
    const earth = this.data.planets.earth?.series
    const earthNow = earth && interpolateHelio(earth, time)
    if (!moon || !earth || !earthNow || alpha <= 0.01 || !this.data.showPlanetOrbits) {
      if (this.moonOrbit) this.moonOrbit.line.show = false
      return
    }
    Matrix4.multiply(this.modelMatrix, Matrix4.fromTranslation(kmToCartesian(earthNow, scratchPlanet), scratchTranslation), this.moonMatrix)
    this.moonLines.modelMatrix = this.moonMatrix
    if (!this.moonOrbit || Math.abs(time - this.moonOrbit.builtAt) > MOON_ORBIT_STEP_MS) {
      const positions: Cartesian3[] = []
      for (let sample = time - MOON_ORBIT_HALF_SPAN_MS; sample <= time + MOON_ORBIT_HALF_SPAN_MS; sample += MOON_ORBIT_STEP_MS) {
        const m = interpolateHelio(moon, sample)
        const e = interpolateHelio(earth, sample)
        if (m && e) positions.push(kmToCartesian([m[0] - e[0], m[1] - e[1], m[2] - e[2]]))
      }
      if (positions.length < 2) return
      if (this.moonOrbit) this.moonOrbit.line.positions = positions
      else this.moonOrbit = { line: this.moonLines.add({ positions, width: 1, material: Material.fromType('Color', { color: Color.WHITE }) }), builtAt: time }
      this.moonOrbit.builtAt = time
    }
    this.moonOrbit.line.show = true
    this.moonOrbit.line.material.uniforms.color = Color.fromCssColorString(planetColors.moon).withAlpha(0.45 * alpha)
  }

  /** Moves the planet orbiter's path with its planet and redraws it around the current time when needed. */
  private updateLocalPath(time: number) {
    const orbit = this.localOrbit
    if (!orbit || orbit.site) return
    const planet = this.planetAt(orbit.planet, time)
    if (!planet) return
    Matrix4.multiply(this.modelMatrix, Matrix4.fromTranslation(kmToCartesian(planet, scratchPlanet), scratchTranslation), this.localMatrix)
    this.localLines.modelMatrix = this.localMatrix
    // Show one orbit back and one ahead; redraw once the time has moved half an orbit from the drawn centre.
    // A flyby is drawn whole.
    const span = orbit.closestKm != null ? orbit.end - orbit.start : Math.min(30 * 86_400, orbit.periodSeconds ?? 86_400) * 1000
    if (!this.localPath || Math.abs(time - this.localPath.center) > span / 2) {
      this.localPath?.path.destroy()
      this.localPath = null
      this.localLines.removeAll()
      const times = orbit.series.times.filter((sample) => sample >= time - span && sample <= time + span)
      if (times.length >= 2) {
        const path = createFarPath(this.scene, this.localLines, times, (sample) => interpolateHelio(orbit.series, sample), this.localMatrix,
          orbit.closestKm != null ? 4000 : undefined)
        path.show = this.localLines.show
        this.localPath = { path, center: time }
      }
    }
    this.localPath?.path.update(time)
  }

  /** Camera range (m) that frames the selected planet orbiter's orbit, rover's site or flyby, or null when not loaded. */
  localViewRange(id: number, time: number) {
    if (this.localOrbit?.id !== id) return null
    if (this.localOrbit.site) return planetViewRange(this.localOrbit.planet) * 0.9
    if (this.localOrbit.closestKm != null) {
      // Frame both the planet and the spacecraft as it passes.
      const local = interpolateHelio(this.localOrbit.series, time)
      const distance = local ? Math.hypot(local[0], local[1], local[2]) : 0
      return Math.max(planetViewRange(this.localOrbit.planet) * 1.2, 8 * this.localOrbit.closestKm * 1000, 3 * distance * 1000)
    }
    const farthest = Math.max(...this.localOrbit.series.positions.map(([x, y, z]) => Math.hypot(x, y, z)))
    return Math.max(planetViewRange(this.localOrbit.planet) * 1.2, 3 * farthest * 1000)
  }

  /** For a rover or lander, the outward direction of its site (ecliptic axes), to look down on it from above. */
  surfaceView(id: number, time: number) {
    const orbit = this.localOrbit
    return orbit?.id === id && orbit.site ? bodyFixedToEcliptic(orbit.planet, time, orbit.site) : null
  }

  /** The planet's name when it hides the selected planet orbiter, rover or lander from `camera` (world m). */
  hiddenBehindPlanet(camera: Cartesian3, time: number) {
    const orbit = this.localOrbit
    const body = orbit && PLANET_BODIES[orbit.planet]
    const planet = orbit && this.planetAt(orbit.planet, time)
    const craft = orbit && this.positionOf(orbit.id, time)
    if (!orbit || !body || !planet || !craft) return null
    const center = Matrix4.multiplyByPoint(this.modelMatrix, kmToCartesian(planet, scratchCenter), scratchCenter)
    const target = Matrix4.multiplyByPoint(this.modelMatrix, kmToCartesian(craft, scratchCraft), scratchCraft)
    // Slightly inside the polar radius, so a craft on the surface doesn't hide itself.
    const radius = body.radii[1] * 1000 * 0.98
    const direction = Cartesian3.subtract(target, camera, scratchDirection)
    const length = Cartesian3.magnitude(direction)
    if (!length) return null
    Cartesian3.divideByScalar(direction, length, direction)
    const offset = Cartesian3.subtract(camera, center, scratchOffset)
    const b = Cartesian3.dot(offset, direction)
    const disc = b * b - (Cartesian3.magnitudeSquared(offset) - radius * radius)
    if (disc < 0) return null
    const near = -b - Math.sqrt(disc)
    return near > 0 && near < length ? bodyInSentence(orbit.planet) : null
  }

  /** A landing site's offset from its body's centre (ecliptic km) at `time`, as the body turns. */
  private siteOffset(id: string, time: number) {
    const site = siteById(id)
    const body = site && PLANET_BODIES[site.body]
    return site && body ? { site, offset: bodyFixedToEcliptic(site.body, time, siteBodyFixed(site, body.radii[0])) } : null
  }

  /** Heliocentric position (km) of a landing site, which turns with its planet or moon. */
  sitePosition(id: string, time: number) {
    const found = this.siteOffset(id, time)
    const planet = found && this.planetAt(found.site.body, time)
    return found?.offset && planet ? [planet[0] + found.offset[0], planet[1] + found.offset[1], planet[2] + found.offset[2]] : null
  }

  /** Outward direction of a landing site (ecliptic axes), to look straight down on it. */
  siteView(id: string, time: number) {
    return this.siteOffset(id, time)?.offset ?? null
  }

  /** World (Earth-fixed, m) position of a landing site at `time`, after `update`. */
  siteWorldPosition(id: string, time: number, result: Cartesian3) {
    const position = this.sitePosition(id, time)
    return position ? Matrix4.multiplyByPoint(this.modelMatrix, kmToCartesian(position, result), result) : null
  }

  /** World (Earth-fixed, m) position of the selected spacecraft at `time`, after `update`. */
  selectedWorldPosition(time: number, result: Cartesian3) {
    const position = this.data.selectedId === null ? null : this.positionOf(this.data.selectedId, time)
    return position ? Matrix4.multiplyByPoint(this.modelMatrix, kmToCartesian(position, result), result) : null
  }

  /**
   * Heliocentric position (km): its planet plus the fine local samples for a planet orbiter, or plus its
   * turning surface site for a rover or lander, else the daily samples. Those can't follow an orbit of a few
   * hours (between them the curve swings far away from the planet), so without fine samples an orbiter is put at its planet.
   */
  positionOf(id: number, time: number) {
    const orbit = this.localOrbit
    if (orbit?.id === id) {
      const planet = this.planetAt(orbit.planet, time)
      const local = orbit.site ? bodyFixedToEcliptic(orbit.planet, time, orbit.site) : this.localOffset(orbit, time)
      if (planet && local) return [planet[0] + local[0], planet[1] + local[1], planet[2] + local[2]]
    }
    if (id === this.data.selectedId && this.data.orbiterPlanet) {
      const planet = this.planetAt(this.data.orbiterPlanet, time)
      if (planet) return planet
    }
    const series = this.data.trajectories.get(id)
    return series ? interpolateHelio(series, time) : null
  }

  /** The time to read an orbiter's fine samples at: `time`, or while its model shows, the nearest one they cover. */
  private localTime({ series: { times }, closestKm }: LocalOrbit, time: number) {
    return this.closeUp && closestKm == null ? Math.min(times[times.length - 1], Math.max(times[0], time)) : time
  }

  private localOffset(orbit: LocalOrbit, time: number) {
    return interpolateHelio(orbit.series, this.localTime(orbit, time))
  }

  /** How the selected spacecraft sits in the world at `time`, for its 3D model. Null for rovers and landers, and while its place is unknown. */
  poseOf(id: number, time: number): CraftPose | null {
    const frame = this.frameAt(time)
    const position = frame && this.positionOf(id, time)
    const orbit = this.localOrbit?.id === id ? this.localOrbit : null
    const planet = orbit && this.planetAt(orbit.planet, time)
    const offset = orbit && !orbit.site ? this.localOffset(orbit, time) : null
    if (!frame || !position || orbit?.site || this.data.list.find((item) => item.id === id)?.surface) return null
    // Shown at its planet, for want of its orbit.
    if (this.data.orbiterPlanet && !(planet && offset)) return null
    const series = this.data.trajectories.get(id)
    const velocity = orbit && offset ? interpolateVelocity(orbit.series, this.localTime(orbit, time)) : series && interpolateVelocity(series, time)
    let clearance = Infinity
    for (const { key } of this.planetMarkers) {
      const body = this.planetAt(key, time)
      const radius = key === 'earth' ? EARTH_RADII[0] : PLANET_BODIES[key]?.radii[0] ?? 0
      if (body) clearance = Math.min(clearance, Math.hypot(...position.map((km, axis) => km - body[axis])) - radius)
    }
    const turned = (value: number[]) => Matrix3.multiplyByVector(frame.rotation, Cartesian3.fromArray(value), new Cartesian3())
    const world = turned(position.map((km) => km * 1000))
    const nearPlanet = orbit && offset && Math.hypot(...offset) < 20 * (PLANET_BODIES[orbit.planet]?.radii[0] ?? EARTH_RADII[0])
    return {
      position: Cartesian3.add(world, frame.origin, world), along: turned(velocity ?? [0, 0, 0]),
      up: turned(nearPlanet ? offset : [0, 0, 1]), sun: Cartesian3.normalize(turned(position.map((km) => -km)), new Cartesian3()),
      clearance: Math.max(0, clearance) * 1000,
      planetRadius: orbit && nearPlanet ? (PLANET_BODIES[orbit.planet]?.radii[0] ?? EARTH_RADII[0]) * 1000 : undefined,
    }
  }

  destroy() {
    this.selectedPath?.path.destroy()
    this.localPath?.path.destroy()
    this.bodies.destroy()
    if (this.scene.isDestroyed()) return
    for (const collection of [this.lines, this.localLines, this.moonLines, ...this.ringCollections(), this.markers, this.labels]) this.scene.primitives.remove(collection)
  }
}

/** Points (km) around the ellipse of the Kepler orbit through position `r` (km) with velocity `v` (km/s). */
function keplerEllipse(r: number[], v: number[], gm: number, segments = 160): number[][] | null {
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const norm = (a: number[]) => Math.hypot(a[0], a[1], a[2])
  const radius = norm(r)
  const h = cross(r, v)
  const hNorm = norm(h)
  const a = 1 / (2 / radius - (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) / gm)
  if (!(a > 0) || !hNorm) return null
  const vh = cross(v, h)
  const eVector = vh.map((value, axis) => value / gm - r[axis] / radius)
  const e = norm(eVector)
  if (e >= 1) return null
  // Periapsis direction; for a near-circular orbit any in-plane direction will do.
  const p = (e > 1e-6 ? eVector.map((value) => value / e) : r.map((value) => value / radius))
  const q = cross(h, p).map((value) => value / hNorm)
  const b = a * Math.sqrt(1 - e * e)
  return Array.from({ length: segments + 1 }, (_, index) => {
    const angle = (index / segments) * Math.PI * 2
    const x = a * (Math.cos(angle) - e)
    const y = b * Math.sin(angle)
    return [x * p[0] + y * q[0], x * p[1] + y * q[1], x * p[2] + y * q[2]]
  })
}
