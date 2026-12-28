import { Cartesian3, Matrix3 } from 'cesium'
import type { NasaModel } from '../shape/nasaModels'
import { modelAttitude, type CraftPose } from './craftPose'

/** A direction a craft can keep part of itself turned to. `sunside` is the side of its orbit the Sun is on. */
type Heading = 'ahead' | 'down' | 'left' | 'sunside' | 'sun' | 'awayFromSun' | 'earth' | 'north'
type Axis = [number, number, number]

/** The part of the model that points exactly at the first heading, and the part turned as near as it goes to the second. */
type FlyingPosition = [Axis, Heading, Axis, Heading]

const X: Axis = [1, 0, 0]
const Y: Axis = [0, 1, 0]
const Z: Axis = [0, 0, 1]
const minus = ([x, y, z]: Axis): Axis => [-x, -y, -z]

/**
 * How well-known craft normally fly, by NASA model folder. Which way they are turned right now isn't in the data. Each
 * file has its own axes, read off the model itself (Cesium's, so Z is up in the file). Solar panels stay as modelled.
 */
const POSITIONS: Record<string, FlyingPosition> = {
  // Modules along the path with Harmony in front, truss across it and above them.
  'International Space Station (ISS) (B)': [Y, 'down', Z, 'ahead'],
  // Telescopes hold still among the stars, their panels or sunshield to the Sun. Hubble's are modelled facing backwards.
  'Hubble Space Telescope (A)': [Z, 'awayFromSun', X, 'north'],
  'James Webb Space Telescope (B)': [minus(Z), 'sun', X, 'north'],
  'Nancy Grace Roman Space Telescope (A)': [Z, 'sun', minus(Y), 'north'],
  'Spitzer Space Telescope': [minus(X), 'sun', Z, 'north'],
  'Kepler (A)': [minus(X), 'sun', Z, 'north'],
  // Earth observers: instruments down, the single solar wing on the sunny side of the orbit.
  'Landsat 7': [X, 'down', Y, 'sunside'],
  'Landsat 8': [Z, 'down', X, 'sunside'],
  Terra: [minus(Z), 'down', X, 'sunside'],
  'Aqua (A)': [minus(Y), 'down', minus(X), 'sunside'],
  'Aura (A)': [Y, 'down', minus(X), 'sunside'],
  // Geostationary: antennas down, panels north and south.
  'Tracking and Data Relay Satellites (TDRS) (D)': [Z, 'down', X, 'left'],
  'Tracking and Data Relay Satellites (TDRS) (B)': [Z, 'down', Y, 'left'],
  'Space Systems Loral (SSL-1300)': [Z, 'down', Y, 'left'],
  // Instruments or heat shield to the Sun.
  'Solar Dynamics Observatory': [Z, 'sun', X, 'north'],
  'Solar and Heliospheric Observatory': [Z, 'sun', X, 'north'],
  'Advanced Composition Explorer': [Z, 'sun', X, 'north'],
  'Solar TErrestrial RElations Observatory (STEREO)': [Z, 'sun', minus(Y), 'earth'],
  'Parker Solar Probe': [minus(X), 'sun', Z, 'north'],
  // Camera or dish to Earth.
  'Deep Space Climate Observatory (DSCOVR) (Triana)': [X, 'earth', Z, 'north'],
  'Voyager Probe (A)': [Z, 'earth', X, 'north'],
  'Pioneer 10': [minus(X), 'earth', Z, 'north'],
  'Juno (B)': [Z, 'earth', X, 'north'],
  // Orbiters: instruments down. The lunar one turns around twice a year to keep its panel on the sunny side.
  'Mars Reconnaissance Orbiter (MRO) (A)': [minus(Z), 'down', minus(X), 'ahead'],
  'Lunar Reconnaissance Orbiter (A)': [minus(X), 'down', minus(Y), 'sunside'],
}

function direction(heading: Heading, { position, along, up, sun }: CraftPose) {
  const result = new Cartesian3()
  switch (heading) {
    case 'ahead': return Cartesian3.clone(along, result)
    case 'down': return Cartesian3.negate(up, result)
    case 'sun': return Cartesian3.clone(sun, result)
    case 'awayFromSun': return Cartesian3.negate(sun, result)
    case 'earth': return Cartesian3.negate(position, result)
    case 'north': return Cartesian3.clone(Cartesian3.UNIT_Z, result)
    default: {
      Cartesian3.cross(up, along, result)
      return heading === 'sunside' && Cartesian3.dot(result, sun) < 0 ? Cartesian3.negate(result, result) : result
    }
  }
}

/** Axes at right angles, the first along `first` and the second as near to `second` as it goes. Null if the two are in line. */
function frame(first: Cartesian3, second: Cartesian3) {
  if (!Cartesian3.magnitude(first) || !Cartesian3.magnitude(second)) return null
  const a = Cartesian3.normalize(first, new Cartesian3())
  const c = Cartesian3.cross(a, Cartesian3.normalize(second, new Cartesian3()), new Cartesian3())
  if (Cartesian3.magnitude(c) < 1e-3) return null
  Cartesian3.normalize(c, c)
  const b = Cartesian3.cross(c, a, new Cartesian3())
  return new Matrix3(a.x, b.x, c.x, a.y, b.y, c.y, a.z, b.z, c.z)
}

/** Which way to turn a craft's model: how it normally flies if that is known, or else a plain view of its side. */
export function flyingAttitude(pose: CraftPose, { title }: NasaModel, result: Matrix3) {
  const position = POSITIONS[title]
  if (!position) return modelAttitude(pose, result)
  const [first, firstHeading, second, secondHeading] = position
  const model = frame(Cartesian3.fromArray(first), Cartesian3.fromArray(second))
  const world = frame(direction(firstHeading, pose), direction(secondHeading, pose))
  if (!model || !world) return modelAttitude(pose, result)
  return Matrix3.multiply(world, Matrix3.transpose(model, model), result)
}
