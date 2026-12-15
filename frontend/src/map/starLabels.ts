import {
  BillboardCollection, Cartesian2, Cartesian3, Color, HorizontalOrigin, LabelCollection, LabelStyle, Matrix3, SceneMode,
  Transforms, VerticalOrigin, type JulianDate, type Scene,
} from 'cesium'
import { NEARBY_LIMIT_LY, REFERENCE_STARS, formatLightYears, starAngles } from './starCatalogue'

/** Ring colours, shared with the settings text. */
export const starRingColors = { bright: '#9cc8ff', nearby: '#f5c26b' }

// Each ring is placed this far from the camera along its star's direction, so it never drifts as the
// camera moves. Far beyond the Moon, so Earth and nearby objects hide it as they should; much farther
// and the label glyphs lose precision and break up.
const STAR_DISTANCE_M = 1e10

function ringImage(color: string, size: number) {
  const r = size / 2 - 1.5
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`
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
  private readonly stopUpdating: () => void
  private visible = false

  constructor(private readonly scene: Scene) {
    const outline = Color.fromCssColorString('#04070c').withAlpha(0.85)
    REFERENCE_STARS.forEach((star) => {
      const nearby = star.distanceLy < NEARBY_LIMIT_LY
      const color = nearby ? starRingColors.nearby : starRingColors.bright
      const size = ringSize(star.magnitude)
      this.billboards.add({ image: ringImage(color, size), width: size, height: size, position: new Cartesian3() })
      this.labels.add({
        text: `${star.name} · ${formatLightYears(star.distanceLy)}`,
        font: '500 12px DM Sans, system-ui, sans-serif',
        fillColor: Color.fromCssColorString(nearby ? '#f8dfae' : '#d6e6ff'),
        outlineColor: outline, outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: star.labelLeft ? HorizontalOrigin.RIGHT : HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER,
        pixelOffset: new Cartesian2((star.labelLeft ? -1 : 1) * (size / 2 + 3), 0), position: new Cartesian3(),
      })
    })
    scene.primitives.add(this.billboards)
    scene.primitives.add(this.labels)
    this.stopUpdating = scene.preRender.addEventListener((_scene: Scene, time: JulianDate) => this.update(time))
  }

  set show(value: boolean) {
    this.visible = value
    this.scene.requestRender()
  }

  private update(time: JulianDate) {
    const show = this.visible && this.scene.mode === SceneMode.SCENE3D
    this.billboards.show = show
    this.labels.show = show
    if (!show) return
    // Cesium draws the sky box with the TEME-to-pseudo-fixed rotation, so use the same one here.
    Transforms.computeTemeToPseudoFixedMatrix(time, this.rotation)
    const camera = this.scene.camera.positionWC
    this.directions.forEach((direction, index) => {
      const position = Matrix3.multiplyByVector(this.rotation, direction, this.scratch)
      Cartesian3.multiplyByScalar(position, STAR_DISTANCE_M, position)
      Cartesian3.add(camera, position, position)
      this.billboards.get(index).position = position
      this.labels.get(index).position = position
    })
  }

  destroy() {
    this.stopUpdating()
    if (this.scene.isDestroyed()) return
    this.scene.primitives.remove(this.labels)
    this.scene.primitives.remove(this.billboards)
  }
}
