import { Cartesian3, Matrix3, Quaternion, type Scene } from 'cesium'
import type { CameraFrame, FarCamera, FarTarget } from '../lagrange'
import { AU_KM } from '../deepSpace'
import { bodyFixedToEcliptic, bodyInSentence, PLANET_BODIES } from './planetBodies'
import { farDistance } from './farRowDetail'
import { CraftModel } from './craftModel'
import { farModelFor } from './farModels'
import type { FlyAlongLook } from './useFlyAlong'
import type { LagrangeScene } from './lagrangeScene'
import type { DeepSpaceScene } from './deepSpaceScene'
import { destinationOf } from './flyAlongTargets'

/** Camera distance (m). The model is drawn to match, so this only has to be small beside any orbit's height. */
const RANGE = 3000
const MIN_RANGE = 900
const MAX_RANGE = 15_000
const MODEL_RADIUS = 520
/** Gap on screen between the craft and the edge of what it looks at. */
const GAP = 8 * Math.PI / 180
const ENTER_MS = 3000
const TURN_MS = 1600
const HALF_DAY_MS = 43_200_000

type View = {
  /** The craft, in the scene's km. */
  craft: number[]
  /** Unit directions: towards what the camera looks at, and roughly "up" on screen. */
  towards: number[]
  up: number[]
  /** Angular radius of what it looks at. */
  size: number
  /** Whether that sits below the craft (a planet it circles or heads for) or above it (Earth, a path ahead). */
  below: boolean
  /** Direction to the Sun. */
  sun: number[]
  travel: number[]
  caption: string
  /** Changes when the camera should turn to something new. */
  subject: string
}

/** Mean equatorial radius (km). Earth is Cesium's own globe, so it isn't among the planet models. */
const radiusOf = (key: string) => PLANET_BODIES[key]?.radii[0] ?? 6378

/** Radius (km) of the flattened body right below the craft, which is `offset` from it. */
function surfaceRadius(key: string, offset: number[], time: number) {
  const pole = bodyFixedToEcliptic(key, time, [0, 0, 1])
  const [equatorial, polar] = PLANET_BODIES[key]?.radii ?? [6378, 6357]
  const sine = pole ? dot(unit(offset), pole) : 0
  return 1 / Math.sqrt((1 - sine * sine) / equatorial ** 2 + sine * sine / polar ** 2)
}

const subtract = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: number[]) => { const length = Math.hypot(...a) || 1; return a.map((value) => value / length) }
const mix = (a: number[], x: number, b: number[], y: number) => a.map((value, axis) => value * x + b[axis] * y)
/** `a` made square to the unit vector `b`; ecliptic north, or another axis, when they line up. */
function square(a: number[], b: number[]) {
  for (const candidate of [unit(a), [0, 0, 1], [1, 0, 0]]) {
    const result = mix(candidate, 1, b, -dot(candidate, b))
    if (Math.hypot(...result) > 0.02) return unit(result)
  }
  return [0, 0, 1]
}
/** Columns → a rotation matrix. */
const columns = (x: number[], y: number[], z: number[], result: Matrix3) => Matrix3.fromArray([...x, ...y, ...z], 0, result)

/** Whether a ball at `center` (radius `radius`) blocks the line from `from` to `to`. */
function blocks(center: number[], radius: number, from: number[], to: number[]) {
  const line = subtract(to, from)
  const direction = unit(line)
  const offset = subtract(center, from)
  const along = dot(offset, direction)
  return along > 0 && along < Math.hypot(...line) && Math.hypot(...mix(offset, 1, direction, -along)) < radius
}

/**
 * Rides with one far spacecraft: the far camera sits just behind it, in axes that turn with the direction it
 * looks in, so dragging and zooming still work and hold while the craft moves. Also draws its NASA model.
 */
export class FlyAlong {
  /** What the caption says; read a few times a second by the controls. */
  caption = ''
  private look: FlyAlongLook = 'earth'
  private model: CraftModel | null = null
  private subject = ''
  private entered = false
  private camera: FarCamera | null = null
  private view: View | null = null
  /** Where an orbiter last was around its planet. */
  private last: { offset: number[]; near: { planet: string; velocity: number[] } } | null = null
  private readonly axes = new Matrix3()
  /** A turn towards something else under way: the axes it began from. */
  private turning: { from: Quaternion; start: number } | null = null
  private readonly turned = new Matrix3()
  private readonly attitude = new Matrix3()
  private readonly position = new Cartesian3()
  private readonly sun = new Cartesian3()

  constructor(scene: Scene, private readonly id: number, private readonly reducedMotion: boolean,
    /** The planet or moon this craft orbits, if any. */
    private readonly circles: string | null) {
    const source = farModelFor(id)
    if (source) this.model = new CraftModel(scene, source)
  }

  get modelShown() {
    return this.entered && Boolean(this.model?.ready)
  }

  /** Turns to look at Earth or ahead; asking for the same again puts the camera back in its place. */
  lookAt(look: FlyAlongLook) {
    this.look = look
    this.subject = ''
  }

  /** For an L1/L2 craft, in the Sun–Earth rotating frame. False when it isn't this ride's craft or has no data yet. */
  rideRotating(camera: FarCamera, frame: CameraFrame, scene: LagrangeScene, target: FarTarget, time: number) {
    if (target.kind !== 'spacecraft' || target.id !== this.id) return false
    const craft = scene.positionOf(target, time)
    const sun = [-AU_KM, 0, 0]
    // Smoothed over a day: the hourly samples are joined by straight lines.
    const before = scene.positionOf(target, time - HALF_DAY_MS) ?? craft
    const after = scene.positionOf(target, time + HALF_DAY_MS) ?? craft
    return this.ride(camera, frame, craft && before && after && this.compose({
      craft, sun, time, earth: [0, 0, 0], travel: subtract(after, before), ahead: destinationOf(this.id, craft[0] < 0),
      bodyAt: (key) => key === 'sun' ? sun : null,
    }))
  }

  /** For any other far craft, in the Sun-centred frame. */
  rideInertial(camera: FarCamera, frame: CameraFrame, scene: DeepSpaceScene, id: number, time: number) {
    if (id !== this.id) return false
    const earth = scene.planetAt('earth', time)
    const planet = this.circles && scene.planetAt(this.circles, time)
    let craft = scene.positionOf(id, time)
    let near = scene.nearbyBody(id, time)
    if (near && craft && planet) this.last = { offset: subtract(craft, planet), near }
    else if (this.last && planet) {
      // Fast playback can outrun an orbiter's fine samples; hold its place around the planet until the next ones load.
      craft = mix(planet, 1, this.last.offset, 1)
      near = this.last.near
    }
    const travel = near?.velocity ?? scene.velocityOf(id, time)
    return this.ride(camera, frame, craft && earth && travel && this.compose({
      craft, earth, travel, time, sun: [0, 0, 0], near: near?.planet, ahead: near?.planet ?? this.circles ?? destinationOf(id),
      bodyAt: (key) => scene.planetAt(key, time),
    }))
  }

  private compose({ craft, earth, sun, travel, time, near, ahead, bodyAt }: {
    craft: number[]; earth: number[]; sun: number[]; travel: number[]; time: number
    /** The body it circles or is passing, and the one it looks ahead to. */
    near?: string; ahead: string | null; bodyAt: (key: string) => number[] | null
  }): View {
    const base = { craft, sun: unit(subtract(sun, craft)), travel: unit(travel) }
    const nearAt = near ? bodyAt(near) : null
    if (this.look === 'earth') {
      const offset = subtract(earth, craft)
      const distance = Math.hypot(...offset)
      const hidden = near && near !== 'earth' && nearAt && blocks(nearAt, radiusOf(near), craft, earth)
      return {
        ...base, towards: unit(offset), up: [0, 0, 1], below: false, size: Math.asin(Math.min(1, radiusOf('earth') / distance)),
        caption: `Looking back at Earth · ${farDistance(distance)}${hidden ? ` · behind ${bodyInSentence(near)} right now` : ''}`,
        subject: 'earth',
      }
    }
    const bodyPosition = ahead && bodyAt(ahead)
    if (!ahead || !bodyPosition) {
      return { ...base, towards: base.travel, up: [0, 0, 1], below: false, size: 0, caption: 'Looking ahead along its path', subject: 'ahead' }
    }
    const offset = subtract(bodyPosition, craft)
    const distance = Math.hypot(...offset)
    const radius = radiusOf(ahead)
    return {
      ...base, towards: unit(offset), below: true, size: Math.asin(Math.min(1, radius / distance)),
      // Around a planet the view faces the way the craft is going, with the horizon beneath it.
      up: near ? travel : [0, 0, 1],
      caption: near && radius / distance > 0.4 ? `Flying over ${bodyInSentence(ahead)} · ${farDistance(Math.max(0, distance - surfaceRadius(ahead, offset, time)))} up`
        : `Looking ${near ? 'at' : 'ahead to'} ${bodyInSentence(ahead)} · ${farDistance(distance)}`,
      subject: ahead,
    }
  }

  private ride(camera: FarCamera, frame: CameraFrame, next: View | null | undefined | false) {
    // Outside the loaded time window the craft has no position: hold the last view.
    const view = this.view = next || this.view
    if (!view) return false
    this.camera = camera
    camera.riding = true
    this.caption = next ? view.caption : 'No position for this time'

    // Tilt away from the subject, so its edge sits a fixed gap below (or above) the craft.
    const side = square(view.up, view.towards)
    const tilt = (view.size + GAP) * (view.below ? 1 : -1)
    let forward = mix(view.towards, Math.cos(tilt), side, Math.sin(tilt))
    let up = mix(side, Math.cos(tilt), view.towards, -Math.sin(tilt))
    let left = cross(up, forward)
    if (view.subject !== this.subject && this.entered && !this.reducedMotion) {
      this.turning = { from: Quaternion.fromRotationMatrix(this.axes), start: performance.now() }
    }
    columns(forward, left, up, this.axes)
    if (this.turning) {
      const progress = Math.min(1, (performance.now() - this.turning.start) / TURN_MS)
      const share = progress * progress * (3 - 2 * progress)
      Matrix3.fromQuaternion(Quaternion.slerp(this.turning.from, Quaternion.fromRotationMatrix(this.axes), share, new Quaternion()), this.axes)
      ;[forward, left, up] = [0, 1, 2].map((index) => Cartesian3.pack(Matrix3.getColumn(this.axes, index, new Cartesian3()), [] as number[]))
      if (progress === 1) this.turning = null
    }
    Matrix3.multiply(frame.rotation, this.axes, this.turned)
    const riding: CameraFrame = { rotation: this.turned, origin: frame.origin }
    const focus = [dot(view.craft, forward), dot(view.craft, left), dot(view.craft, up)]

    if (view.subject !== this.subject) {
      // Already riding, the camera only turns with the axes above and goes back to its place behind the craft.
      if (this.entered) camera.recentre(RANGE, this.reducedMotion ? 0 : TURN_MS, [-1, 0, 0])
      else camera.flyTo(focus, RANGE, riding, this.reducedMotion ? 0 : ENTER_MS, false, [-1, 0, 0])
      this.subject = view.subject
      this.entered = true
    }
    camera.update(riding, () => focus)
    if (!camera.flying) camera.limitRange(MIN_RANGE, MAX_RANGE)

    if (this.model) {
      // Real attitudes aren't in the data: the model keeps its top up and its side turned a little to its path.
      const top = square(near(view), view.travel)
      const facing = mix(view.travel, Math.cos(0.6), cross(top, view.travel), Math.sin(0.6))
      Matrix3.multiply(frame.rotation, columns(facing, cross(top, facing), top, this.attitude), this.attitude)
      Cartesian3.fromElements(view.craft[0] * 1000, view.craft[1] * 1000, view.craft[2] * 1000, this.position)
      Matrix3.multiplyByVector(frame.rotation, this.position, this.position)
      Cartesian3.add(this.position, frame.origin, this.position)
      Matrix3.multiplyByVector(frame.rotation, Cartesian3.fromArray(view.sun, 0, this.sun), this.sun)
      this.model.place(this.position, this.attitude, MODEL_RADIUS, this.sun)
    }
    return true
  }

  destroy() {
    if (this.camera) this.camera.riding = false
    this.model?.destroy()
    this.model = null
  }
}

/** The model's "up": away from a planet beneath it, else ecliptic north. */
const near = (view: View) => view.below && view.size > 0.05 ? view.towards.map((value) => -value) : [0, 0, 1]
