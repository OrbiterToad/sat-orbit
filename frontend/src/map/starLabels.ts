import {
  BillboardCollection, Cartesian2, Cartesian3, Color, Ellipsoid, HorizontalOrigin, IntersectionTests, LabelCollection, LabelStyle,
  Matrix3, Ray, SceneMode, SceneTransforms, ScreenSpaceEventHandler, ScreenSpaceEventType, Transforms, VerticalOrigin,
  type JulianDate, type Scene,
} from 'cesium'
import { pickAround } from './sharpness'
import { NEARBY_LIMIT_LY, REFERENCE_STARS, formatLightYears, starAngles } from './starCatalogue'

/** Ring colours, shared with the settings text. */
export const starRingColors = { bright: '#9cc8ff', nearby: '#f5c26b' }

// Each ring is placed this far from the camera along its star's direction, so it never drifts as the
// camera moves. Far beyond the Moon, so Earth and nearby objects hide it as they should; much farther
// and the label glyphs lose precision and break up. Far spacecraft models are drawn larger than this, so
// while one shows the rings move out just past it (see `beyond`).
const STAR_DISTANCE_M = 1e10
// A click or tap this close to a ring (in CSS pixels) picks its star; rings are small and touch is coarse.
const PICK_RADIUS_PX = 18
const SELECTED_SCALE = 1.45

function ringImage(color: string, size: number) {
  const r = size / 2 - 1.5
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size * 2}" height="${size * 2}" viewBox="0 0 ${size} ${size}">`
    + `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#04070c" stroke-opacity="0.55" stroke-width="3"/>`
    + `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="1.4"/>`
    + `</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function ringSize(magnitude: number) {
  if (magnitude < 0) return 28
  if (magnitude < 1) return 24
  return 20
}

/**
 * Circles and names the brightest and nearest stars over the star background. The rings use the
 * same celestial-to-Earth-fixed rotation as Cesium's sky box, so they sit on the stars drawn there.
 * Only shown in 3D, like the star background.
 */
export class StarLabels {
  private readonly billboards = new BillboardCollection()
  private readonly labels = new LabelCollection()
  /** Unit direction of each star in the sky box's celestial frame. */
  private readonly directions = REFERENCE_STARS.map((star) => {
    const { ra, dec } = starAngles(star)
    return new Cartesian3(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec))
  })
  private readonly rotation = new Matrix3()
  private readonly scratch = new Cartesian3()
  private readonly sightline = new Ray()
  /**
   * Places the rings, as a primitive of its own just ahead of them. The far and follow cameras move in the scene's
   * preRender event, and every turn of the Earth-fixed frame sweeps them along: by over a million km a second out at Voyager.
   * Primitives update after all of that, so the rings never lag a frame behind the star background.
   */
  private readonly placer = {
    update: ({ time }: { time: JulianDate }) => this.update(time),
    isDestroyed: () => false,
    destroy: () => undefined,
  }
  private visible = false
  /** Distance (m) from the camera to the far side of the spacecraft model on show, which hides the stars behind it; 0 without one. */
  beyond = 0
  private selected: number | null = null
  private readonly windowScratch = new Cartesian2()
  private readonly hoverHandler: ScreenSpaceEventHandler
  private hovering = false

  constructor(private readonly scene: Scene) {
    const outline = Color.fromCssColorString('#04070c').withAlpha(0.85)
    REFERENCE_STARS.forEach((star, index) => {
      const nearby = star.distanceLy < NEARBY_LIMIT_LY
      const color = nearby ? starRingColors.nearby : starRingColors.bright
      const size = ringSize(star.magnitude)
      this.billboards.add({ id: { starIndex: index }, image: ringImage(color, size), width: size, height: size, position: new Cartesian3() })
      this.labels.add({
        id: { starIndex: index },
        text: `${star.name} · ${formatLightYears(star.distanceLy)}`,
        font: '500 12px DM Sans, system-ui, sans-serif',
        fillColor: Color.fromCssColorString(nearby ? '#f8dfae' : '#d6e6ff'),
        outlineColor: outline, outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: star.labelLeft ? HorizontalOrigin.RIGHT : HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER,
        pixelOffset: new Cartesian2((star.labelLeft ? -1 : 1) * (size / 2 + 3), 0), position: new Cartesian3(),
      })
    })
    scene.primitives.add(this.placer)
    scene.primitives.add(this.billboards)
    scene.primitives.add(this.labels)
    // Show a pointer over a ring, so the stars read as clickable.
    this.hoverHandler = new ScreenSpaceEventHandler(scene.canvas)
    this.hoverHandler.setInputAction((event: ScreenSpaceEventHandler.MotionEvent) => {
      const hovering = this.nearestStar(event.endPosition) !== null
      if (hovering === this.hovering) return
      this.hovering = hovering
      scene.canvas.style.cursor = hovering ? 'pointer' : ''
    }, ScreenSpaceEventType.MOUSE_MOVE)
  }

  set show(value: boolean) {
    this.visible = value
    if (!value && this.hovering) {
      this.hovering = false
      this.scene.canvas.style.cursor = ''
    }
    this.scene.requestRender()
  }

  private get active() {
    return this.visible && this.scene.mode === SceneMode.SCENE3D
  }

  /** Enlarges the ring of the star whose details are open. */
  set highlight(index: number | null) {
    const scaleRing = (star: number, scale: number) => {
      this.billboards.get(star).scale = scale
      const offset = (ringSize(REFERENCE_STARS[star].magnitude) * scale) / 2 + 3
      this.labels.get(star).pixelOffset = new Cartesian2((REFERENCE_STARS[star].labelLeft ? -1 : 1) * offset, 0)
    }
    if (this.selected !== null) scaleRing(this.selected, 1)
    this.selected = index
    if (index !== null) scaleRing(index, SELECTED_SCALE)
    this.scene.requestRender()
  }

  /**
   * The star under a click: its ring or name, or else the nearest ring within a few pixels that Earth
   * doesn't hide. Null when nothing is there, or when something else (a spacecraft, a planet) was hit.
   */
  starAt(position: Cartesian2): number | null {
    if (!this.active) return null
    const picked: unknown = pickAround(this.scene, position, 3)
    const pickedId = (picked as { id?: { starIndex?: number } } | undefined)?.id
    if (typeof pickedId?.starIndex === 'number') return pickedId.starIndex
    if (picked) return null
    return this.nearestStar(position)
  }

  private nearestStar(position: Cartesian2): number | null {
    if (!this.active) return null
    const camera = this.scene.camera.positionWC
    let best: number | null = null
    let bestDistance = PICK_RADIUS_PX
    for (let index = 0; index < this.billboards.length; index++) {
      const world = this.billboards.get(index).position
      const screen = SceneTransforms.worldToWindowCoordinates(this.scene, world, this.windowScratch)
      if (!screen) continue
      const distance = Math.hypot(screen.x - position.x, screen.y - position.y)
      if (distance >= bestDistance) continue
      const direction = Cartesian3.normalize(Cartesian3.subtract(world, camera, this.scratch), this.scratch)
      if (IntersectionTests.rayEllipsoid(new Ray(camera, direction), Ellipsoid.WGS84)) continue
      best = index
      bestDistance = distance
    }
    return best
  }

  private update(time: JulianDate) {
    const show = this.active
    this.billboards.show = show
    this.labels.show = show
    if (!show) return
    // Cesium draws the sky box with the TEME-to-pseudo-fixed rotation, so use the same one here.
    Transforms.computeTemeToPseudoFixedMatrix(time, this.rotation)
    const camera = this.scene.camera.positionWC
    const distance = Math.max(STAR_DISTANCE_M, this.beyond * 1.1)
    Cartesian3.clone(camera, this.sightline.origin)
    this.directions.forEach((direction, index) => {
      const position = Matrix3.multiplyByVector(this.rotation, direction, this.scratch)
      // Billboards and labels aren't depth-tested against the globe, so hide stars behind Earth by hand.
      Cartesian3.clone(position, this.sightline.direction)
      const hidden = Boolean(IntersectionTests.rayEllipsoid(this.sightline, Ellipsoid.WGS84))
      Cartesian3.multiplyByScalar(position, distance, position)
      Cartesian3.add(camera, position, position)
      const billboard = this.billboards.get(index)
      const label = this.labels.get(index)
      billboard.position = position
      label.position = position
      billboard.show = !hidden
      label.show = !hidden
    })
  }

  destroy() {
    this.hoverHandler.destroy()
    if (this.scene.isDestroyed()) return
    this.scene.primitives.remove(this.labels)
    this.scene.primitives.remove(this.billboards)
    this.scene.primitives.remove(this.placer)
  }
}
