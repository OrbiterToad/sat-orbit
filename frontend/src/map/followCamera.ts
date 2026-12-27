import { Cartesian3, Math as CesiumMath, Matrix3, Quaternion, SceneMode, type Camera, type Scene } from 'cesium'

const FLIGHT_MS = 1300
/** Distance from Earth's centre that frames a satellite, as a multiple of the satellite's own. */
export const FRAMING = 2.4
/**
 * How fast the view may turn to keep north up: radians per real second, or per radian of orbit when that is faster.
 * Near the poles north swings round almost at once, and the view would flip with it.
 */
const NORTH_TURN_RATE = 1
const NORTH_TURN_PER_ORBIT = 2

type Flight = {
  start: number
  /** Where the camera was: direction from Earth's centre, distance, and its axes. */
  from: Cartesian3; distance: number; axes: Quaternion
  /** The same on the 2D map: longitude, latitude (radians) and the width of the view (metres). */
  longitude: number; latitude: number; width: number
}

const ease = (t: number) => t * t * (3 - 2 * t)
export const rotate = (rotation: Quaternion, vector: Cartesian3, result = new Cartesian3()) =>
  Matrix3.multiplyByVector(Matrix3.fromQuaternion(rotation), vector, result)

/** The turn around Earth's centre that brings unit vector `from` to `to`, or `share` of it. */
export function arc(from: Cartesian3, to: Cartesian3, share = 1) {
  const axis = Cartesian3.cross(from, to, new Cartesian3())
  const angle = Math.atan2(Cartesian3.magnitude(axis), Cartesian3.dot(from, to))
  if (Cartesian3.magnitude(axis) < 1e-14) {
    if (angle < 1) return Quaternion.clone(Quaternion.IDENTITY)
    // Exactly opposite: any way round will do.
    Cartesian3.cross(from, Math.abs(from.z) < 0.9 ? Cartesian3.UNIT_Z : Cartesian3.UNIT_X, axis)
  }
  return Quaternion.fromAxisAngle(axis, angle * share)
}

/** North along the ground below `up`; at a pole, where there is none, any direction along the ground. */
export function northAt(up: Cartesian3) {
  const reference = Math.abs(up.z) > 1 - 1e-9 ? Cartesian3.UNIT_X : Cartesian3.UNIT_Z
  const north = Cartesian3.multiplyByScalar(up, -Cartesian3.dot(reference, up), new Cartesian3())
  return Cartesian3.normalize(Cartesian3.add(reference, north, north), north)
}

const axesOf = (direction: Cartesian3, up: Cartesian3, right: Cartesian3) =>
  Quaternion.fromRotationMatrix(new Matrix3(right.x, up.x, -direction.x, right.y, up.y, -direction.y, right.z, up.z, -direction.z))

const viewWidth = (camera: Camera) => {
  const { right, left } = camera.frustum as unknown as { right: number; left: number }
  return right - left
}

/**
 * Keeps the camera with a satellite, moved a little every frame. It flies to the satellite once and then turns around Earth
 * with it, as if fixed to it, so whatever zoom and tilt the visitor chooses stays as it is.
 */
export class FollowCamera {
  flying = false
  private flight: Flight | null = null
  private framed = false
  private mode: SceneMode | null = null
  private last: Cartesian3 | null = null
  private north = new Cartesian3()
  private lastFrame = 0

  constructor(private readonly scene: Scene) {}

  /** Fly to the satellite again on the next step. */
  reframe() {
    this.framed = this.flying = false
    this.flight = null
    this.last = null
  }

  /** The camera is moved by something else for now; carry on from wherever that leaves it. */
  suspend() {
    this.last = null
  }

  step(satellite: Cartesian3, reducedMotion: boolean) {
    const { mode, camera } = this.scene
    if (mode === SceneMode.MORPHING) return this.reframe()
    if (mode !== this.mode) this.reframe()
    this.mode = mode
    const now = performance.now()
    if (reducedMotion) {
      // No flights and no moving along, but a new selection is still framed once.
      if (!this.framed) this.place(satellite, 1, this.takeOff(now))
      this.framed = true
      return
    }
    if (!this.framed) {
      if (!this.flight) {
        camera.cancelFlight()
        this.flight = this.takeOff(now)
      }
      const progress = Math.min(1, (now - this.flight.start) / FLIGHT_MS)
      this.place(satellite, ease(progress), this.flight)
      // Also on the last frame of the flight, or the view stays turned by however far the satellite got since the one before.
      this.north = northAt(Cartesian3.normalize(satellite, new Cartesian3()))
      this.framed = progress === 1
      this.flying = !this.framed
      if (this.framed) this.flight = null
    } else if (this.last) {
      if (mode === SceneMode.SCENE2D) this.slide(this.last, satellite)
      else this.turn(this.last, satellite, Math.min(0.1, (now - this.lastFrame) / 1000))
    } else this.north = northAt(Cartesian3.normalize(satellite, new Cartesian3()))
    this.last = Cartesian3.clone(satellite)
    this.lastFrame = now
  }

  private takeOff(now: number): Flight {
    const { camera, mode } = this.scene
    const ground = camera.positionCartographic
    return {
      start: now, from: Cartesian3.normalize(camera.positionWC, new Cartesian3()), distance: Cartesian3.magnitude(camera.positionWC),
      axes: axesOf(camera.directionWC, camera.upWC, camera.rightWC),
      longitude: ground.longitude, latitude: ground.latitude, width: mode === SceneMode.SCENE2D ? viewWidth(camera) : 0,
    }
  }

  /** Puts the camera `share` of the way from take-off to straight above the satellite, wherever that is by now. */
  private place(satellite: Cartesian3, share: number, flight: Flight) {
    const { camera, mode, ellipsoid } = this.scene
    const distance = Cartesian3.magnitude(satellite) * FRAMING
    if (mode === SceneMode.SCENE2D) {
      const ground = ellipsoid.cartesianToCartographic(satellite)
      if (!ground) return
      const width = Math.min(distance - ellipsoid.maximumRadius, 2 * Math.PI * ellipsoid.maximumRadius)
      camera.setView({ destination: Cartesian3.fromRadians(
        CesiumMath.negativePiToPi(flight.longitude + CesiumMath.negativePiToPi(ground.longitude - flight.longitude) * share),
        CesiumMath.lerp(flight.latitude, ground.latitude, share),
        Math.exp(CesiumMath.lerp(Math.log(flight.width), Math.log(width), share)), ellipsoid) })
      return
    }
    const above = Cartesian3.normalize(satellite, new Cartesian3())
    const down = Cartesian3.negate(above, new Cartesian3())
    const up = northAt(above)
    const target = axesOf(down, up, Cartesian3.cross(down, up, new Cartesian3()))
    // Turning around Earth keeps Earth in view; what the tilt and heading still differ by is blended in on top.
    const whole = arc(flight.from, above)
    const path = arc(flight.from, above, share)
    const rest = Quaternion.multiply(Quaternion.conjugate(whole, new Quaternion()), target, new Quaternion())
    const axes = Quaternion.multiply(path, Quaternion.slerp(flight.axes, rest, share, new Quaternion()), new Quaternion())
    // Climb on long ways round, rather than racing along just above the ground.
    const angle = Cartesian3.angleBetween(flight.from, above)
    const between = Math.sqrt(flight.distance * distance)
    const climb = Math.max(0, ellipsoid.maximumRadius * (1 + angle) - between) * 4 * share * (1 - share)
    const reach = Math.exp(CesiumMath.lerp(Math.log(flight.distance), Math.log(distance), share)) + climb
    camera.setView({
      destination: Cartesian3.multiplyByScalar(rotate(path, flight.from), reach, new Cartesian3()),
      orientation: { direction: rotate(axes, new Cartesian3(0, 0, -1)), up: rotate(axes, Cartesian3.UNIT_Y) },
    })
  }

  /** 3D: turns the camera around Earth's centre with the satellite. */
  private turn(from: Cartesian3, to: Cartesian3, seconds: number) {
    const { camera } = this.scene
    const before = Cartesian3.normalize(from, new Cartesian3())
    const above = Cartesian3.normalize(to, new Cartesian3())
    const along = arc(before, above)
    const north = rotate(along, this.north)
    const trueNorth = northAt(above)
    const off = Math.atan2(Cartesian3.dot(Cartesian3.cross(north, trueNorth, new Cartesian3()), above), Cartesian3.dot(north, trueNorth))
    const limit = Math.max(NORTH_TURN_RATE * seconds, NORTH_TURN_PER_ORBIT * Cartesian3.angleBetween(before, above))
    const twist = Quaternion.fromAxisAngle(above, CesiumMath.clamp(off, -limit, limit))
    const rotation = Quaternion.multiply(twist, along, new Quaternion())
    rotate(twist, north, this.north)
    for (const axis of [camera.direction, camera.up, camera.right]) rotate(rotation, axis, axis)
    const distance = Cartesian3.magnitude(camera.position)
    const fromDistance = Cartesian3.magnitude(from)
    const ground = this.groundRadius(camera.position)
    rotate(rotation, camera.position, camera.position)
    // On a stretched orbit, back off as the satellite climbs, so it never passes the camera. Below the satellite, stay at the
    // same height above the ground instead, which is up to 21 km closer to Earth's centre at the poles.
    const wanted = distance > fromDistance ? distance * Cartesian3.magnitude(to) / fromDistance
      : distance + this.groundRadius(camera.position) - ground
    Cartesian3.multiplyByScalar(camera.position, wanted / distance, camera.position)
  }

  private groundRadius(position: Cartesian3) {
    const surface = this.scene.ellipsoid.scaleToGeocentricSurface(position, new Cartesian3())
    return surface ? Cartesian3.magnitude(surface) : 0
  }

  /** 2D: slides the map along with the satellite, the short way round. */
  private slide(from: Cartesian3, to: Cartesian3) {
    const { camera, ellipsoid, mapProjection } = this.scene
    const start = ellipsoid.cartesianToCartographic(from)
    const end = ellipsoid.cartesianToCartographic(to)
    if (!start || !end) return
    const half = Math.PI * ellipsoid.maximumRadius
    const wrap = (x: number) => x - 2 * half * Math.round(x / (2 * half))
    const a = mapProjection.project(start)
    const b = mapProjection.project(end)
    camera.position.x = wrap(camera.position.x + wrap(b.x - a.x))
    camera.position.y += b.y - a.y
  }
}
