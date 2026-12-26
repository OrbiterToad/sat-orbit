import { Math as CesiumMath, PerspectiveFrustum, SceneMode, type Scene } from 'cesium'

/** Cesium's default field of view, across the longer side of the map. */
const FOV = CesiumMath.toRadians(60)

/**
 * On phones the canvas keeps one size and stays centred in the part of the map the sheet leaves free,
 * running on underneath it. Resizing it with the sheet would stretch, blank or jump the picture.
 * On wide screens the canvas is exactly the visible part.
 */
function visibleSize({ canvas }: Scene) {
  const box = canvas.parentElement ?? canvas
  return { width: box.clientWidth, height: box.clientHeight }
}

/** Where the visible part of the map starts, in canvas coordinates (CSS pixels from the canvas top). */
export function visibleTop({ canvas }: Scene) {
  return -canvas.offsetTop
}

/**
 * Keeps the field of view at 60° across the visible part of the map rather than across the whole
 * canvas, so the globe eases to the size that fits as the sheet moves. Returns a cleanup function.
 */
export function frameVisibleMap(scene: Scene): () => void {
  return scene.preUpdate.addEventListener(() => {
    const { frustum } = scene.camera
    if (scene.mode === SceneMode.MORPHING || !(frustum instanceof PerspectiveFrustum)) return
    const { width, height } = visibleSize(scene)
    const { clientWidth, clientHeight } = scene.canvas
    if (!width || !height || !clientWidth || !clientHeight) return
    const fov = 2 * Math.atan(Math.tan(FOV / 2) * Math.max(clientWidth, clientHeight) / Math.max(width, height))
    if (frustum.fov !== fov) frustum.fov = fov
  })
}

/** How much farther away something must be to fit the visible part of the map when it was fitted to the whole canvas. */
export function visibleFitScale(scene: Scene) {
  const { width, height } = visibleSize(scene)
  const { clientWidth, clientHeight } = scene.canvas
  return Math.max(1, Math.min(clientWidth, clientHeight) / Math.max(1, Math.min(width, height)))
}
