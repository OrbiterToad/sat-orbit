import {
  BoundingSphere, Cartesian3, ComponentDatatype, EllipsoidGeometry, Geometry, GeometryAttribute, GeometryInstance,
  Material, MaterialAppearance, Math as CesiumMath, Matrix3, Matrix4, PerspectiveFrustum, Primitive, PrimitiveType,
  type Scene,
} from 'cesium'
import { ellipsoidRadius, phobosRadius, shapeGeometry } from './moonShapes'

/**
 * True-size, textured, Sun-lit 3D planets for the Sun-centred view.
 *
 * Each planet is a Cesium primitive whose model matrix places it at its heliocentric position and turns it
 * with the IAU rotation model (pole direction and prime meridian), so axial tilt and spin follow the
 * simulation clock. Planets are drawn only once they would be more than about a pixel across, and their
 * textures load the first time they are drawn. Earth is the Cesium globe itself and is not drawn here.
 * The moons of Mars, the large moons of Jupiter and Saturn, and Charon, are drawn the same way, at their planet's position plus their own offset.
 *
 * Textures: Solar System Scope (https://www.solarsystemscope.com/textures/), CC BY 4.0, built from NASA data.
 * Pluto (colour) and Charon: New Horizons maps, NASA/JHUAPL/SwRI and USGS. Ceres: Dawn map, NASA/JPL/DLR via USGS.
 * Their southern areas in polar night during the visit were never photographed and are filled with a plain average
 * tone. Eris and Makemake have never been mapped, so they are plain globes.
 * Phobos: Viking map, NASA/JPL/USGS, by Phil Stooke, with its brightness evened out. Deimos: Viking map from NASA 3D
 * Resources; the parts never photographed are filled with a plain average tone.
 * Rotation: IAU WGCCRE 2015 report (Archinal et al. 2018), constant and linear terms only; Mars uses the IAU 2009
 * model instead, and the Moon the 2015 report's full model with its periodic terms (they move its face by up
 * to ~3.5°). Days count in TDB, as in Horizons.
 */

type PlanetBody = {
  /** Equatorial and polar radius in km. */
  radii: [number, number]
  /** North pole right ascension and declination (ICRF, degrees). */
  pole: [number, number]
  /** Pole drift per Julian century (degrees), where the model has one. */
  poleRate?: [number, number]
  /** Prime meridian W = w0 + rate · days since J2000 (degrees). */
  w0: number
  rate: number
  texture: string | null
  /** Plain colour for bodies without a texture map. */
  tint?: string
  ring?: { inner: number; outer: number; texture: string }
  /** Glows by itself instead of being lit by the Sun (the Sun itself). */
  emissive?: boolean
  /** A dwarf planet: listed apart from the planets, and hidden with the "Dwarf planets" setting. */
  dwarf?: boolean
  /** A globe that isn't round: the radius (km) at each latitude and longitude (radians). */
  shape?: () => (latitude: number, longitude: number) => number
  /** For a moon of Mars, Jupiter, Saturn or Pluto: the planet it orbits, which lists it under its moons. */
  parent?: string
  /** Pole (ra, dec) and prime meridian (degrees) at `days` since J2000, for bodies whose rotation has periodic terms. */
  orientation?: (days: number) => { ra: number; dec: number; w: number }
}

const sin = (degrees: number) => Math.sin(degrees * Math.PI / 180)
const cos = (degrees: number) => Math.cos(degrees * Math.PI / 180)

/**
 * The Moon's IAU 2015 rotation model, in the mean Earth/polar axis frame that published landing-site
 * coordinates use. It is tidally locked, so W advances once per orbit and the same face points at Earth.
 */
export function moonOrientation(days: number) {
  const T = days / 36_525
  const E = [
    0, 125.045 - 0.0529921 * days, 250.089 - 0.1059842 * days, 260.008 + 13.0120009 * days, 176.625 + 13.3407154 * days,
    357.529 + 0.9856003 * days, 311.589 + 26.4057084 * days, 134.963 + 13.064993 * days, 276.617 + 0.3287146 * days,
    34.226 + 1.7484877 * days, 15.134 - 0.1589763 * days, 119.743 + 0.0036096 * days, 239.961 + 0.1643573 * days,
    25.053 + 12.9590088 * days,
  ]
  const ra = 269.9949 + 0.0031 * T - 3.8787 * sin(E[1]) - 0.1204 * sin(E[2]) + 0.07 * sin(E[3]) - 0.0172 * sin(E[4])
    + 0.0072 * sin(E[6]) - 0.0052 * sin(E[10]) + 0.0043 * sin(E[13])
  const dec = 66.5392 + 0.013 * T + 1.5419 * cos(E[1]) + 0.0239 * cos(E[2]) - 0.0278 * cos(E[3]) + 0.0068 * cos(E[4])
    - 0.0029 * cos(E[6]) + 0.0009 * cos(E[7]) + 0.0008 * cos(E[10]) - 0.0009 * cos(E[13])
  const w = 38.3213 + 13.17635815 * days - 1.4e-12 * days * days + 3.561 * sin(E[1]) + 0.1208 * sin(E[2]) - 0.0642 * sin(E[3])
    + 0.0158 * sin(E[4]) + 0.0252 * sin(E[5]) - 0.0066 * sin(E[6]) - 0.0047 * sin(E[7]) - 0.0046 * sin(E[8])
    + 0.0028 * sin(E[9]) + 0.0052 * sin(E[10]) + 0.004 * sin(E[11]) + 0.0019 * sin(E[12]) - 0.0044 * sin(E[13])
  return { ra, dec, w }
}

/** Mimas's IAU 2015 model: unlike the other moons, its periodic terms are large (W swings by up to ~45°). */
function mimasOrientation(days: number) {
  const T = days / 36_525
  const S3 = 177.4 - 36_505.5 * T
  const S5 = 316.45 + 506.2 * T
  return {
    ra: 40.66 - 0.036 * T + 13.56 * sin(S3),
    dec: 83.52 - 0.004 * T - 1.53 * cos(S3),
    w: 333.46 + 381.994555 * days - 13.48 * sin(S3) - 44.85 * sin(S5),
  }
}

/** The IAU 2015 models of the moons of Mars, with their periodic terms (up to ~3°). Both always show Mars the same face. */
function phobosOrientation(days: number) {
  const T = days / 36_525
  const M = [190.72646643 + 15_917.10818695 * T, 21.4689247 + 31_834.27934054 * T, 332.86082793 + 19_139.89694742 * T, 394.93256437 + 38_280.79631835 * T]
  // Phobos's orbit is slowly shrinking, so its turn speeds up with time.
  const M5 = 189.6327156 + 41_215_158.1842005 * T + 12.711923222 * T * T
  return {
    ra: 317.67071657 - 0.10844326 * T - 1.78428399 * sin(M[0]) + 0.02212824 * sin(M[1]) - 0.01028251 * sin(M[2]) - 0.00475595 * sin(M[3]),
    dec: 52.88627266 - 0.06134706 * T - 1.07516537 * cos(M[0]) + 0.00668626 * cos(M[1]) - 0.0064874 * cos(M[2]) + 0.00281576 * cos(M[3]),
    w: 35.1877444 + 1128.84475928 * days + 9.536137e-9 * days * days + 1.42421769 * sin(M[0]) - 0.02273783 * sin(M[1])
      + 0.00410711 * sin(M[2]) + 0.00631964 * sin(M[3]) - 1.143 * sin(M5),
  }
}

function deimosOrientation(days: number) {
  const T = days / 36_525
  const M = [121.46893664 + 660.22803474 * T, 231.05028581 + 660.9912354 * T, 251.37314025 + 1320.50145245 * T,
    217.98635955 + 38_279.9612555 * T, 196.19729402 + 19_139.83628608 * T]
  return {
    ra: 316.65705808 - 0.10518014 * T + 3.09217726 * sin(M[0]) + 0.22980637 * sin(M[1]) + 0.06418655 * sin(M[2])
      + 0.02533537 * sin(M[3]) + 0.00778695 * sin(M[4]),
    dec: 53.50992033 - 0.05979094 * T + 1.83936004 * cos(M[0]) + 0.1432532 * cos(M[1]) + 0.01911409 * cos(M[2])
      - 0.0148259 * cos(M[3]) + 0.0019243 * cos(M[4]),
    w: 79.39932954 + 285.16188899 * days - 2.73954829 * sin(M[0]) - 0.39968606 * sin(M[1]) - 0.06563259 * sin(M[2])
      - 0.0291294 * sin(M[3]) + 0.0169916 * sin(M[4]),
  }
}

const sharp = (name: string) => new URL(`../assets/planets/${name}.webp`, import.meta.url).href
const light = (name: string) => new URL(`../assets/planets/1k/${name}.webp`, import.meta.url).href

export const PLANET_BODIES: Record<string, PlanetBody> = {
  // The Sun, at the heliocentric origin. IAU 2015: Carrington rotation, 25.38 days at the equator.
  sun: { radii: [695_700, 695_700], pole: [286.13, 63.87], w0: 84.176, rate: 14.1844, texture: 'sun', emissive: true },
  mercury: { radii: [2440.53, 2438.26], pole: [281.0103, 61.4155], w0: 329.5988, rate: 6.1385108, texture: 'mercury' },
  venus: { radii: [6051.8, 6051.8], pole: [272.76, 67.16], w0: 160.2, rate: -1.4813688, texture: 'venus' },
  moon: { radii: [1737.4, 1737.4], pole: [269.9949, 66.5392], w0: 38.3213, rate: 13.17635815, texture: 'moon', orientation: moonOrientation },
  // IAU 2009 for Mars: the 2015 model needs its large slow periodic terms (0.4° to 1.6°) to be right.
  mars: { radii: [3396.19, 3376.2], pole: [317.68143, 52.8865], poleRate: [-0.1061, -0.0609], w0: 176.63, rate: 350.89198226, texture: 'mars' },
  // Phobos and Deimos are lumps rather than balls: the longest and the polar half-axis, and a shape for the globe itself.
  phobos: { radii: [13, 9.1], pole: [317.671, 52.886], w0: 35.188, rate: 1128.84475928, texture: 'phobos', parent: 'mars', orientation: phobosOrientation, shape: phobosRadius },
  deimos: { radii: [7.8, 5.1], pole: [316.657, 53.51], w0: 79.399, rate: 285.16188899, texture: 'deimos', parent: 'mars', orientation: deimosOrientation, shape: () => ellipsoidRadius([7.8, 6, 5.1]) },
  jupiter: { radii: [71492, 66854], pole: [268.056595, 64.495303], w0: 284.95, rate: 870.536, texture: 'jupiter' },
  // The Galilean moons. Mean radii; IAU 2015 constant and linear terms (their periodic terms are under 0.1°).
  // Checked against Horizons: each keeps longitude 0 within ~3° of facing its planet (Iapetus ~7°).
  // Textures: NASA 3D Resources (Voyager and Galileo maps); all four are tidally locked.
  io: { radii: [1821.6, 1821.6], pole: [268.05, 64.5], w0: 200.39, rate: 203.4889538, texture: 'io', parent: 'jupiter' },
  europa: { radii: [1560.8, 1560.8], pole: [268.08, 64.51], w0: 36.022, rate: 101.3747235, texture: 'europa', parent: 'jupiter' },
  ganymede: { radii: [2631.2, 2631.2], pole: [268.2, 64.57], w0: 44.064, rate: 50.3176081, texture: 'ganymede', parent: 'jupiter' },
  callisto: { radii: [2410.3, 2410.3], pole: [268.72, 64.83], w0: 259.51, rate: 21.5710715, texture: 'callisto', parent: 'jupiter' },
  saturn: {
    radii: [60268, 54364], pole: [40.589, 83.537], w0: 38.9, rate: 810.7939024, texture: 'saturn',
    ring: { inner: 74_500, outer: 140_220, texture: new URL('../assets/planets/saturn-ring.webp', import.meta.url).href },
  },
  // Saturn's round moons, all tidally locked. Textures: NASA 3D Resources (Voyager and Cassini maps); Titan's is its haze.
  mimas: { radii: [198.2, 198.2], pole: [40.66, 83.52], w0: 333.46, rate: 381.994555, texture: 'mimas', parent: 'saturn', orientation: mimasOrientation },
  enceladus: { radii: [252.1, 252.1], pole: [40.66, 83.52], w0: 6.32, rate: 262.7318996, texture: 'enceladus', parent: 'saturn' },
  tethys: { radii: [531.1, 531.1], pole: [40.66, 83.52], w0: 8.95, rate: 190.6979085, texture: 'tethys', parent: 'saturn' },
  dione: { radii: [561.4, 561.4], pole: [40.66, 83.52], w0: 357.6, rate: 131.5349316, texture: 'dione', parent: 'saturn' },
  rhea: { radii: [763.5, 763.5], pole: [40.38, 83.55], w0: 235.16, rate: 79.6900478, texture: 'rhea', parent: 'saturn' },
  titan: { radii: [2574.73, 2574.73], pole: [39.4827, 83.4279], w0: 186.5855, rate: 22.5769768, texture: 'titan', parent: 'saturn' },
  iapetus: { radii: [734.5, 734.5], pole: [318.16, 75.03], w0: 355.2, rate: 4.5379572, texture: 'iapetus', parent: 'saturn' },
  uranus: { radii: [25559, 24973], pole: [257.311, -15.175], w0: 203.81, rate: -501.1600928, texture: 'uranus' },
  neptune: { radii: [24764, 24341], pole: [299.36, 43.46], w0: 249.978, rate: 541.1397757, texture: 'neptune' },
  // Dwarf planets, inner to outer. Ceres and Pluto follow the IAU 2015 report. The poles of Makemake and Eris aren't
  // known; their plain globes look the same from every side, so ecliptic north and the measured spin rate stand in.
  ceres: { radii: [482.1, 445.9], pole: [291.418, 66.764], w0: 170.65, rate: 952.1532, texture: 'ceres', dwarf: true },
  pluto: { radii: [1188.3, 1188.3], pole: [132.993, -6.163], w0: 302.695, rate: 56.3625225, texture: 'pluto', dwarf: true },
  // Pluto and Charon always show each other the same face.
  charon: { radii: [606, 606], pole: [132.993, -6.163], w0: 122.695, rate: 56.3625225, texture: 'charon', parent: 'pluto' },
  makemake: { radii: [717, 717], pole: [270, 66.56], w0: 0, rate: 378.4, texture: null, tint: '#c79f86', dwarf: true },
  eris: { radii: [1163, 1163], pole: [270, 66.56], w0: 0, rate: 22.8, texture: null, tint: '#dcdad6', dwarf: true },
}

export const planetName = (key: string) => `${key.charAt(0).toUpperCase()}${key.slice(1)}`
/** The name as it reads inside a sentence: "on the Moon", "on Mars". */
export const bodyInSentence = (key: string) => key === 'moon' || key === 'sun' ? `the ${planetName(key)}` : planetName(key)

/** What kind of body a Planets-tab entry is, for headers. */
export const bodyKind = (key: string) => key === 'sun' ? 'Star' : key === 'moon' ? 'Moon of Earth' : PLANET_BODIES[key]?.parent ? `Moon of ${planetName(PLANET_BODIES[key].parent!)}` : PLANET_BODIES[key]?.dwarf ? 'Dwarf planet' : 'Planet'

/** The Sun, the planets, the Moon and the dwarf planets: the bodies listed on their own, not under a planet. */
export const MAIN_BODIES = Object.keys(PLANET_BODIES).filter((key) => !PLANET_BODIES[key].parent)

/** The moons listed under a planet, inner to outer. */
export const moonsOf = (planet: string) => Object.keys(PLANET_BODIES).filter((key) => PLANET_BODIES[key].parent === planet)

/** The dwarf planets, inner to outer. */
export const DWARF_PLANETS = MAIN_BODIES.filter((key) => PLANET_BODIES[key].dwarf)

/** The dwarf planet a body is or orbits (Charon gives Pluto), or null for everything else. */
export function dwarfSystem(key: string | null | undefined) {
  const main = key ? PLANET_BODIES[key]?.parent ?? key : null
  return main && PLANET_BODIES[main]?.dwarf ? main : null
}

/** Planets with moons drawn here: Mars, Jupiter, Saturn and Pluto. */
export const MOON_SYSTEMS = MAIN_BODIES.filter((key) => moonsOf(key).length)

/** Camera range (m) that frames a planet, with its rings, when flying to it. */
export function planetViewRange(key: string) {
  // Earth is the Cesium globe, not one of these bodies; flybys of it still need a sensible range.
  if (key === 'earth') return 6371 * 4 * 1000
  const body = PLANET_BODIES[key]
  if (!body) return 2e10
  return Math.max(body.radii[0] * 4, (body.ring?.outer ?? 0) * 2.8) * 1000
}

const J2000 = Date.UTC(2000, 0, 1, 12)
const obliquity = CesiumMath.toRadians(23.43928)
// Equatorial (ICRF) → ecliptic J2000, the frame the planet positions use.
const equatorialToEcliptic = Matrix3.fromRotationX(-obliquity)

function useSharpTextures() {
  if (!window.matchMedia('(pointer: fine)').matches) return false
  if (Math.min(window.screen.width, window.screen.height) < 700) return false
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return !connection?.saveData
}

function tintTexture(color: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 4
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = color
    context.fillRect(0, 0, 4, 4)
  }
  return canvas.toDataURL()
}

// Day side from the Sun's direction, a soft terminator and a faint night side.
const surfaceSource = `
czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  vec3 sunEC = normalize(czm_viewRotation * sunDirectionWC);
  float cosine = dot(normalize(materialInput.normalEC), sunEC);
  float lit = 0.025 + 0.975 * smoothstep(-0.04, 0.22, cosine) * (0.35 + 0.65 * clamp(cosine, 0.0, 1.0));
  material.diffuse = texture(image, materialInput.st).rgb * lit;
  return material;
}`

// The Sun: unlit, with limb darkening so the disc looks round rather than flat.
const sunSource = `
czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  float mu = clamp(dot(normalize(materialInput.normalEC), normalize(materialInput.positionToEyeEC)), 0.0, 1.0);
  float limb = 1.0 - 0.6 * (1.0 - pow(mu, 0.5));
  material.diffuse = min(texture(image, materialInput.st).rgb * vec3(1.35, 1.15, 0.9) * limb * 1.25, vec3(1.0));
  return material;
}`

// Rings: radial transparency strip, dimmed on the side facing away from the Sun.
const ringSource = `
czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  vec4 ring = texture(image, vec2(materialInput.st.s, 0.5));
  vec3 sunEC = normalize(czm_viewRotation * sunDirectionWC);
  vec3 normalEC = normalize(materialInput.normalEC);
  bool sunSide = dot(normalEC, sunEC) * dot(normalEC, normalize(materialInput.positionToEyeEC)) > 0.0;
  material.diffuse = ring.rgb * (sunSide ? 0.95 : 0.45);
  material.alpha = ring.a * opacity;
  return material;
}`

/** A flat annulus in the planet's equatorial plane (metres), with s running from the inner to the outer edge. */
function ringGeometry(inner: number, outer: number, segments = 256) {
  const positions = new Float64Array((segments + 1) * 2 * 3)
  const normals = new Float32Array((segments + 1) * 2 * 3)
  const st = new Float32Array((segments + 1) * 2 * 2)
  const indices = new Uint16Array(segments * 6)
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    positions.set([inner * cos, inner * sin, 0, outer * cos, outer * sin, 0], i * 6)
    normals.set([0, 0, 1, 0, 0, 1], i * 6)
    st.set([0, i / segments, 1, i / segments], i * 4)
    if (i < segments) {
      const a = i * 2
      indices.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6)
    }
  }
  return new Geometry({
    attributes: {
      position: new GeometryAttribute({ componentDatatype: ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: positions }),
      normal: new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 3, values: normals }),
      st: new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 2, values: st }),
    } as unknown as ConstructorParameters<typeof Geometry>[0]['attributes'],
    indices,
    primitiveType: PrimitiveType.TRIANGLES,
    boundingSphere: new BoundingSphere(Cartesian3.ZERO, outer),
  })
}

type Body = {
  key: string
  data: PlanetBody
  globe: Primitive
  ring: Primitive | null
  materials: Material[]
  matrix: Matrix4
}

const scratchRotation = new Matrix3()
const scratchSpin = new Matrix3()
const scratchOrientation = new Matrix3()
const scratchTilt = new Matrix3()
const scratchNode = new Matrix3()
const scratchPosition = new Cartesian3()
const scratchSun = new Cartesian3()

/** Body-fixed → ICRF rotation from the IAU pole and prime meridian at `time`. */
function bodyToIcrf(data: PlanetBody, time: number, result: Matrix3) {
  // The IAU models count days in TDB, which runs 69.184 s ahead of UTC (unchanged since the 2017 leap second).
  const days = (time + 69_184 - J2000) / 86_400_000
  const centuries = days / 36_525
  const { ra, dec, w: meridian } = data.orientation?.(days) ?? {
    ra: data.pole[0] + (data.poleRate?.[0] ?? 0) * centuries,
    dec: data.pole[1] + (data.poleRate?.[1] ?? 0) * centuries,
    w: data.w0 + data.rate * days,
  }
  const w = CesiumMath.toRadians(meridian % 360)
  Matrix3.fromRotationZ(CesiumMath.toRadians(ra + 90), scratchNode)
  Matrix3.fromRotationX(CesiumMath.toRadians(90 - dec), scratchTilt)
  Matrix3.fromRotationZ(w, scratchSpin)
  Matrix3.multiply(scratchNode, scratchTilt, result)
  return Matrix3.multiply(result, scratchSpin, result)
}

const scratchSite = new Matrix3()

/** A body-fixed offset (km) from a planet's centre, as an ecliptic J2000 offset at `time`, such as a rover's site. */
export function bodyFixedToEcliptic(key: string, time: number, km: number[]) {
  const data = PLANET_BODIES[key]
  if (!data) return null
  Matrix3.multiply(equatorialToEcliptic, bodyToIcrf(data, time, scratchSite), scratchSite)
  const result = Matrix3.multiplyByVector(scratchSite, Cartesian3.fromArray(km), new Cartesian3())
  return [result.x, result.y, result.z]
}

export class PlanetBodies {
  private readonly bodies: Body[] = []
  private visible = false
  private readonly sharp = useSharpTextures()

  constructor(private readonly scene: Scene) {
    for (const [key, data] of Object.entries(PLANET_BODIES)) {
      const image = data.texture ? (this.sharp ? sharp(data.texture) : light(data.texture)) : tintTexture(data.tint ?? '#999999')
      const surface = new Material({
        fabric: { type: `PlanetSurface-${key}`, uniforms: { image, sunDirectionWC: new Cartesian3(1, 0, 0) }, source: data.emissive ? sunSource : surfaceSource },
        translucent: false,
      })
      const [equatorial, polar] = data.radii
      const globe = new Primitive({
        geometryInstances: new GeometryInstance({
          id: { surfacePlanet: key },
          geometry: data.shape ? shapeGeometry(data.shape()) : new EllipsoidGeometry({
            radii: new Cartesian3(equatorial * 1000, equatorial * 1000, polar * 1000),
            vertexFormat: MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat,
            stackPartitions: 48,
            slicePartitions: 96,
          }),
        }),
        appearance: new MaterialAppearance({ material: surface, flat: true, materialSupport: MaterialAppearance.MaterialSupport.TEXTURED, closed: true }),
        asynchronous: false,
        show: false,
      })
      scene.primitives.add(globe)
      const materials = [surface]
      let ring: Primitive | null = null
      if (data.ring) {
        const ringMaterial = new Material({
          fabric: { type: `PlanetRing-${key}`, uniforms: { image: data.ring.texture, sunDirectionWC: new Cartesian3(1, 0, 0), opacity: 1 }, source: ringSource },
          translucent: true,
        })
        materials.push(ringMaterial)
        ring = new Primitive({
          geometryInstances: new GeometryInstance({ geometry: ringGeometry(data.ring.inner * 1000, data.ring.outer * 1000) }),
          appearance: new MaterialAppearance({
            material: ringMaterial, flat: true, translucent: true, closed: false, faceForward: false,
            materialSupport: MaterialAppearance.MaterialSupport.TEXTURED,
            // Seen from both sides; translucent, so it doesn't write depth.
            renderState: { cull: { enabled: false }, depthMask: false },
          }),
          asynchronous: false,
          allowPicking: false,
          show: false,
        })
        scene.primitives.add(ring)
      }
      this.bodies.push({ key, data, globe, ring, materials, matrix: new Matrix4() })
    }
  }

  set show(value: boolean) {
    this.visible = value
    if (value) return
    for (const body of this.bodies) {
      body.globe.show = false
      if (body.ring) body.ring.show = false
    }
  }

  /**
   * Places the planets for `time`. `rotation`/`origin` map heliocentric ecliptic metres to Cesium's world;
   * `positions` holds each planet's heliocentric position in km. Returns each planet's on-screen radius in
   * pixels, so its dot marker can give way to the globe.
   */
  update(time: number, rotation: Matrix3, origin: Cartesian3, positions: Record<string, number[] | null>) {
    const radii: Record<string, number> = {}
    const camera = this.scene.camera
    const frustum = camera.frustum
    const fovy = frustum instanceof PerspectiveFrustum && frustum.fovy ? frustum.fovy : CesiumMath.toRadians(60)
    const pixelsPerRadian = this.scene.canvas.clientHeight / 2 / Math.tan(fovy / 2)
    for (const body of this.bodies) {
      const km = positions[body.key]
      if (!km || !this.visible) {
        body.globe.show = false
        if (body.ring) body.ring.show = false
        radii[body.key] = 0
        continue
      }
      // World position: rotation · p + origin.
      const world = Matrix3.multiplyByVector(rotation, Cartesian3.fromElements(km[0] * 1000, km[1] * 1000, km[2] * 1000, scratchPosition), scratchPosition)
      Cartesian3.add(world, origin, world)
      const distance = Math.max(1, Cartesian3.distance(world, camera.positionWC))
      const outer = (body.data.ring?.outer ?? body.data.radii[0]) * 1000
      const radiusPx = (body.data.radii[0] * 1000 / distance) * pixelsPerRadian
      const extentPx = (outer / distance) * pixelsPerRadian
      radii[body.key] = radiusPx
      const drawn = extentPx > 0.75
      body.globe.show = drawn
      if (body.ring) body.ring.show = drawn
      if (!drawn) continue

      // Orientation: world ← ecliptic (rotation) ← ICRF ← body-fixed.
      Matrix3.multiply(rotation, equatorialToEcliptic, scratchRotation)
      Matrix3.multiply(scratchRotation, bodyToIcrf(body.data, time, scratchOrientation), scratchRotation)
      Matrix4.fromRotationTranslation(scratchRotation, world, body.matrix)
      body.globe.modelMatrix = body.matrix
      if (body.ring) body.ring.modelMatrix = body.matrix

      if (body.data.emissive) continue
      // The Sun sits at the heliocentric origin, which is `origin` in world coordinates.
      const sun = Cartesian3.normalize(Cartesian3.subtract(origin, world, scratchSun), scratchSun)
      const opacity = CesiumMath.clamp((extentPx - 0.75) / 1.5, 0, 1)
      for (const material of body.materials) material.uniforms.sunDirectionWC = Cartesian3.clone(sun, material.uniforms.sunDirectionWC)
      if (body.ring) body.materials[1].uniforms.opacity = opacity
    }
    return radii
  }

  /** Body-fixed metres → Cesium world for a planet drawn in the last `update`, or null when it isn't drawn. */
  bodyMatrix(key: string) {
    const body = this.bodies.find((item) => item.key === key)
    return body?.globe.show ? body.matrix : null
  }

  destroy() {
    if (this.scene.isDestroyed()) return
    for (const body of this.bodies) {
      this.scene.primitives.remove(body.globe)
      if (body.ring) this.scene.primitives.remove(body.ring)
    }
  }
}
