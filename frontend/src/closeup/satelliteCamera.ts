import { Cartesian3, Math as CesiumMath, Matrix3, Quaternion, type Camera } from 'cesium'
import { FarCamera, type CameraFrame } from '../lagrange'
import { arc, northAt, rotate } from '../map/followCamera'

/** Zooming out this far, as a multiple of the satellite's distance from Earth's centre, hands the camera back. */
const LET_GO = 1.5
/** How quickly the view swings round to a satellite that wasn't at its centre. */
const AIM_MS = 180

/**
 * Holds the camera to a satellite around Earth, so zooming goes to the satellite instead of the ground below it, and
 * dragging turns the view around it. It takes over and lets go without moving the camera.
 */
export class SatelliteCamera {
  private readonly holder: FarCamera
  private readonly frame: CameraFrame = { rotation: new Matrix3(), origin: new Cartesian3() }
  private up = new Cartesian3()
  private north = new Cartesian3()
  private range = 0
  private lastStep = 0

  constructor(private readonly camera: Camera) {
    this.holder = new FarCamera(camera)
  }

  get engaged() {
    return this.holder.engaged
  }

  attach(satellite: Cartesian3) {
    if (this.engaged) return
    this.up = Cartesian3.normalize(satellite, new Cartesian3())
    this.north = northAt(this.up)
    this.place(satellite)
    this.holder.attach([0, 0, 0], this.frame)
    this.range = Cartesian3.magnitude(this.camera.position)
    this.lastStep = performance.now()
  }

  step(satellite: Cartesian3) {
    const up = Cartesian3.normalize(satellite, new Cartesian3())
    // Turned along with the satellite rather than kept to north, which would spin the view near the poles.
    const along = rotate(arc(this.up, up), this.north)
    this.up = up
    this.north = Cartesian3.normalize(Cartesian3.subtract(along, Cartesian3.multiplyByScalar(up, Cartesian3.dot(along, up), new Cartesian3()), along), along)
    this.place(satellite)
    this.holder.update(this.frame, () => null)
    const now = performance.now()
    this.aim(1 - Math.exp(-(now - this.lastStep) / AIM_MS))
    this.lastStep = now
    const range = Cartesian3.magnitude(this.camera.position)
    if (range > this.range * (1 + 1e-9) && range > LET_GO * Cartesian3.magnitude(satellite)) this.release()
    this.range = range
  }

  release() {
    if (this.engaged) this.holder.release()
  }

  private place(satellite: Cartesian3) {
    const { rotation, origin } = this.frame
    Matrix3.setColumn(rotation, 0, Cartesian3.cross(this.north, this.up, new Cartesian3()), rotation)
    Matrix3.setColumn(rotation, 1, this.north, rotation)
    Matrix3.setColumn(rotation, 2, this.up, rotation)
    Cartesian3.clone(satellite, origin)
  }

  /** Turns the view `share` of the way to the satellite. */
  private aim(share: number) {
    const { camera } = this
    const towards = Cartesian3.negate(camera.position, new Cartesian3())
    if (!Cartesian3.magnitude(towards)) return
    Cartesian3.normalize(towards, towards)
    const off = Cartesian3.angleBetween(camera.direction, towards)
    if (off < 1e-6) return
    const turn = arc(camera.direction, towards, off < CesiumMath.toRadians(0.05) ? 1 : share)
    for (const axis of [camera.direction, camera.up, camera.right]) rotate(turn as Quaternion, axis, axis)
  }
}
