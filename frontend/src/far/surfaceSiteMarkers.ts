import { Cartesian2, Cartesian3, Matrix4, SceneTransforms, type Scene } from 'cesium'
import { sitesOn, siteBodyFixed } from './surfaceSites'

// The lander and rover icons of SurfaceIcons.tsx, as SVG paths.
const ICON_PATHS = {
  lander: ['M7 9h10l-1 5H8z', 'M9 14l-4 6M15 14l4 6M12 14v6', 'M3 20h4M17 20h4', 'M12 9V6', 'M9 4a4 4 0 0 0 6 0'],
  rover: ['M7 4h4', 'M9 4v7', 'M3 11h16l2 3H3z', 'M5 14v2M12 14v2M19 14v2', ...[3, 10, 17].map((x) => `M${x} 18.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0`)],
}
const colors = { robotic: '#e6ecf2', crewed: '#ffd36b', outline: '#071018' }

function iconSvg(kind: 'lander' | 'rover', color: string) {
  const paths = ICON_PATHS[kind].join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
    + `<path d="${paths}" stroke="${colors.outline}" stroke-width="4.5"/><path d="${paths}" stroke="${color}" stroke-width="2"/></svg>`
}

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Landing-site markers on one 3D body, drawn as HTML over the globe. Each site's body-fixed position goes
 * through the body's matrix and onto the screen in double precision every frame, so the markers stay on
 * their spot however far the body is from Earth (Cesium billboards lose precision past ~1e11 m, which put
 * Mars sites off the planet). Icons fade in once the body is big on screen and names once the camera is
 * close; sites on the side facing away are hidden.
 */
export class SurfaceSiteMarkers {
  private readonly layer = document.createElement('div')
  private readonly items: { element: HTMLDivElement; label: HTMLSpanElement; position: Cartesian3 }[] = []
  private readonly inverse = new Matrix4()
  private readonly camera = new Cartesian3()
  private readonly offset = new Cartesian3()
  private readonly world = new Cartesian3()
  private readonly screen = new Cartesian2()
  private visible = false

  constructor(private readonly scene: Scene, readonly body: string, radiusKm: number) {
    this.layer.className = 'surface-site-layer'
    this.layer.hidden = true
    this.layer.setAttribute('aria-hidden', 'true')
    scene.canvas.parentElement?.appendChild(this.layer)
    for (const site of sitesOn(body)) {
      const [x, y, z] = siteBodyFixed(site, radiusKm + 0.2)
      const element = document.createElement('div')
      element.className = `surface-site${site.crewed ? ' crewed' : ''}`
      element.innerHTML = iconSvg(site.kind, site.crewed ? colors.crewed : colors.robotic)
      const label = document.createElement('span')
      label.textContent = site.name
      element.appendChild(label)
      this.layer.appendChild(element)
      this.items.push({ element, label, position: new Cartesian3(x * 1000, y * 1000, z * 1000) })
    }
  }

  set show(value: boolean) {
    this.visible = value
    if (!value) this.layer.hidden = true
  }

  /** Places the sites with the body's body-fixed matrix (null when it isn't drawn) and its on-screen radius. */
  update(matrix: Matrix4 | null, radiusPx: number) {
    const icons = smoothstep(50, 110, radiusPx)
    const names = smoothstep(260, 420, radiusPx)
    this.layer.hidden = !this.visible || !matrix || icons <= 0.01
    if (this.layer.hidden || !matrix) return
    this.layer.style.opacity = String(icons)
    // A site shows only on the side facing the camera.
    Matrix4.multiplyByPoint(Matrix4.inverseTransformation(matrix, this.inverse), this.scene.camera.positionWC, this.camera)
    for (const { element, label, position } of this.items) {
      const facing = Cartesian3.dot(position, Cartesian3.subtract(this.camera, position, this.offset)) > 0
      const projected = facing
        ? SceneTransforms.worldToWindowCoordinates(this.scene, Matrix4.multiplyByPoint(matrix, position, this.world), this.screen)
        : undefined
      element.hidden = !projected
      if (!projected) continue
      element.style.transform = `translate(${projected.x}px, ${projected.y}px)`
      label.style.opacity = String(names)
    }
  }

  destroy() {
    this.layer.remove()
  }
}
