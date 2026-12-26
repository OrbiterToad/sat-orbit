import type { Cartesian2, Scene, Viewer } from 'cesium'

/** Beyond 2 canvas pixels per CSS pixel the eye gains little, while a 3× phone would draw over twice as many pixels. */
const MAX_PIXEL_RATIO = 2
/** Most canvas pixels drawn per frame, so a large 4K window doesn't overload an integrated GPU. */
const MAX_CANVAS_PIXELS = 6_000_000
/**
 * How far map tiles may be stretched before finer ones load (Cesium's default is 2). Place names are
 * part of the tile images, so stretched tiles mean soft names; much lower and the names get too small to read.
 */
const TILE_DETAIL = 1.5

/**
 * Draws the globe at the screen's real pixel density. Cesium otherwise draws one pixel per CSS
 * pixel, which the browser then stretches: blocky lines, dots and globe edge on phones and on
 * desktops with display scaling. Returns a cleanup function.
 */
export function sharpenGlobe(viewer: Viewer): () => void {
  const { canvas } = viewer.scene
  viewer.scene.globe.maximumScreenSpaceError = TILE_DETAIL
  const apply = () => {
    if (viewer.isDestroyed()) return
    const density = window.devicePixelRatio || 1
    const area = Math.max(1, canvas.clientWidth * canvas.clientHeight)
    const affordable = Math.max(1, Math.sqrt(MAX_CANVAS_PIXELS / area))
    viewer.useBrowserRecommendedResolution = false
    viewer.resolutionScale = Math.min(density, MAX_PIXEL_RATIO, affordable) / density
  }
  apply()
  const observer = new ResizeObserver(apply)
  observer.observe(canvas)
  // Browser zoom and moving the window to another screen change the density and fire a resize.
  window.addEventListener('resize', apply)
  return () => {
    observer.disconnect()
    window.removeEventListener('resize', apply)
  }
}

/** `scene.pick` with the size of the search area in CSS pixels; Cesium itself counts canvas pixels. */
export function pickAround(scene: Scene, position: Cartesian2, size: number): unknown {
  const canvasPixels = Math.round(size * (scene.canvas.width / Math.max(1, scene.canvas.clientWidth)))
  return scene.pick(position, canvasPixels, canvasPixels)
}
