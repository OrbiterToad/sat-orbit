import { Cartesian3, Matrix3 } from 'cesium'
import { rotatingToFixed } from '../lagrange'

/** Where a craft is and which way it faces in one frame, in world (Earth-fixed) metres and unit directions. */
export type CraftPose = {
  position: Cartesian3
  /** The way it travels. */
  along: Cartesian3
  /** Away from the planet beneath it, or ecliptic north far from any. */
  up: Cartesian3
  sun: Cartesian3
  /** Distance (m) to the nearest planet or moon's surface. */
  clearance: number
  /** Radius (m) of the planet it orbits, which can come between it and the camera, if any. */
  planetRadius?: number
}

/** Bounding radius (m) of the drawn model, for each metre to the nearest surface: near a planet, and in open space. */
const NEAR_SHARE = 1 / 30
const NEAR_MAX = 80_000
const OPEN_SHARE = 1 / 1200

/**
 * How large (m) to draw a craft's model. At true size it would only show within a few hundred metres, some fifty presses of
 * Zoom in away. Drawn larger it shows after about ten, while it stays small beside its distance to the nearest planet.
 */
export const modelRadius = (clearance: number) =>
  Math.max(400, Math.min(clearance * NEAR_SHARE, NEAR_MAX), clearance * OPEN_SHARE)

const EARTH_RADIUS = 6_378_137
/** Earth's rotation (rad/s). */
const EARTH_ROTATION = 7.292115e-5
const STEP_MS = 5000
const scratchRotation = new Matrix3()

/** The pose of a satellite around Earth. `positionAt` also gives its position a little earlier or later. */
export function earthPose(positionAt: (result: Cartesian3, offsetMs?: number) => Cartesian3 | null, time: number): CraftPose | null {
  const position = positionAt(new Cartesian3())
  if (!position) return null
  const later = positionAt(new Cartesian3(), STEP_MS)
  const earlier = positionAt(new Cartesian3(), -STEP_MS)
  // Its path past the stars rather than over the ground, which for a geostationary satellite would be none.
  const along = new Cartesian3(-position.y * EARTH_ROTATION, position.x * EARTH_ROTATION, 0)
  if (later && earlier) {
    const moved = Cartesian3.subtract(later, earlier, later)
    Cartesian3.add(along, Cartesian3.multiplyByScalar(moved, 500 / STEP_MS, moved), along)
  }
  const sun = Matrix3.getColumn(rotatingToFixed(time, scratchRotation), 0, new Cartesian3())
  return {
    position, along, up: Cartesian3.normalize(position, new Cartesian3()), sun: Cartesian3.negate(sun, sun),
    clearance: Cartesian3.magnitude(position) - EARTH_RADIUS,
  }
}

/** For craft without a known flying position: the model keeps its top up and its side turned a little to its path. */
export function modelAttitude({ along, up }: CraftPose, result: Matrix3) {
  const top = Cartesian3.normalize(up, new Cartesian3())
  const left = Cartesian3.cross(top, along, new Cartesian3())
  if (Cartesian3.magnitude(left) < 0.02 * Cartesian3.magnitude(along) || !Cartesian3.magnitude(along)) {
    Cartesian3.cross(top, Math.abs(top.x) < 0.9 ? Cartesian3.UNIT_X : Cartesian3.UNIT_Y, left)
  }
  Cartesian3.normalize(left, left)
  const forward = Cartesian3.cross(left, top, new Cartesian3())
  const facing = Cartesian3.add(Cartesian3.multiplyByScalar(forward, Math.cos(0.6), forward),
    Cartesian3.multiplyByScalar(left, Math.sin(0.6), left), forward)
  const side = Cartesian3.cross(top, facing, new Cartesian3())
  Matrix3.setColumn(result, 0, facing, result)
  Matrix3.setColumn(result, 1, side, result)
  return Matrix3.setColumn(result, 2, top, result)
}
