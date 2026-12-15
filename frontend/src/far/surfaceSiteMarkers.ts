import {
  BillboardCollection, Cartesian2, Cartesian3, Color, LabelCollection, LabelStyle, Matrix4, VerticalOrigin,
  type Billboard, type Label, type Scene,
} from 'cesium'
import { sitesOn, siteBodyFixed } from './surfaceSites'

// The lander and rover icons of SurfaceIcons.tsx, as SVG paths for Cesium billboards.
const ICON_PATHS = {
  lander: ['M7 9h10l-1 5H8z', 'M9 14l-4 6M15 14l4 6M12 14v6', 'M3 20h4M17 20h4', 'M12 9V6', 'M9 4a4 4 0 0 0 6 0'],
  rover: ['M7 4h4', 'M9 4v7', 'M3 11h16l2 3H3z', 'M5 14v2M12 14v2M19 14v2', ...[3, 10, 17].map((x) => `M${x} 18.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0`)],
}
const colors = { robotic: '#e6ecf2', crewed: '#ffd36b', outline: '#071018' }
const outline = Color.fromCssColorString(colors.outline)

function iconImage(kind: 'lander' | 'rover', color: string) {
  const paths = ICON_PATHS[kind].join(' ')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + `<path d="${paths}" stroke="${colors.outline}" stroke-width="4.5"/><path d="${paths}" stroke="${color}" stroke-width="2"/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Landing-site markers on one 3D body. Both collections use the body's body-fixed matrix, so the sites turn
 * with it. Icons fade in once the body is big on screen and names once the camera is close; sites on the side
 * facing away are hidden.
 */
export class SurfaceSiteMarkers {
  private readonly billboards = new BillboardCollection()
  private readonly labels = new LabelCollection()
  private readonly items: { billboard: Billboard; label: Label; color: Color; position: Cartesian3 }[] = []
  private readonly inverse = new Matrix4()
  private readonly camera = new Cartesian3()
  private readonly offset = new Cartesian3()
  private visible = false

  constructor(private readonly scene: Scene, readonly body: string, radiusKm: number) {
    for (const collection of [this.billboards, this.labels]) {
      collection.show = false
      scene.primitives.add(collection)
    }
    sitesOn(body).forEach((site, index) => {
      const color = Color.fromCssColorString(site.crewed ? colors.crewed : colors.robotic)
      const [x, y, z] = siteBodyFixed(site, radiusKm + 0.2)
      const position = new Cartesian3(x * 1000, y * 1000, z * 1000)
      const id = { surfaceSite: `${body}:${index}` }
      const billboard = this.billboards.add({
        id, position, image: iconImage(site.kind, site.crewed ? colors.crewed : colors.robotic), width: 22, height: 22,
        verticalOrigin: VerticalOrigin.BOTTOM, disableDepthTestDistance: Number.POSITIVE_INFINITY,
      })
      const label = this.labels.add({
        id, position, text: site.name, font: '500 12px DM Sans, sans-serif', fillColor: color,
        outlineColor: outline, outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cartesian2(13, -12), disableDepthTestDistance: Number.POSITIVE_INFINITY,
      })
      this.items.push({ billboard, label, color, position })
    })
  }

  set show(value: boolean) {
    this.visible = value
    if (!value) this.billboards.show = this.labels.show = false
  }

  /** Places the sites with the body's body-fixed matrix (null when it isn't drawn) and its on-screen radius. */
  update(matrix: Matrix4 | null, radiusPx: number) {
    const icons = smoothstep(50, 110, radiusPx)
    const names = smoothstep(260, 420, radiusPx)
    this.billboards.show = this.visible && Boolean(matrix) && icons > 0.01
    this.labels.show = this.visible && Boolean(matrix) && names > 0.01
    if (!matrix) return
    this.billboards.modelMatrix = this.labels.modelMatrix = matrix
    // A site shows only on the side facing the camera. The icons stand up from the surface, so a depth test
    // would let far-side icons poke out past the Moon's edge; this check hides them instead.
    Matrix4.multiplyByPoint(Matrix4.inverseTransformation(matrix, this.inverse), this.scene.camera.positionWC, this.camera)
    for (const { billboard, label, color, position } of this.items) {
      const facing = Cartesian3.dot(position, Cartesian3.subtract(this.camera, position, this.offset)) > 0
      billboard.show = label.show = facing
      billboard.color = Color.WHITE.withAlpha(icons)
      label.fillColor = color.withAlpha(names)
      label.outlineColor = outline.withAlpha(names)
    }
  }

  destroy() {
    if (this.scene.isDestroyed()) return
    this.scene.primitives.remove(this.billboards)
    this.scene.primitives.remove(this.labels)
  }
}
