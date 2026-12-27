import { Cartesian3, type Scene } from 'cesium'

/**
 * Zooming with the pointer exactly over the point the camera looks straight down at makes Cesium divide by zero,
 * and a camera without a position stops the globe. This puts the camera back a hair (some 60 m) to the side, where zooming works.
 * Returns a cleanup function.
 */
export function guardZoom(scene: Scene): () => void {
  const good = { position: new Cartesian3(), direction: new Cartesian3(), up: new Cartesian3(), right: new Cartesian3() }
  const parts = ['position', 'direction', 'up', 'right'] as const
  return scene.preUpdate.addEventListener(() => {
    const { camera } = scene
    if (parts.every((part) => Number.isFinite(Cartesian3.magnitudeSquared(camera[part])))) {
      for (const part of parts) Cartesian3.clone(camera[part], good[part])
      return
    }
    for (const part of parts) Cartesian3.clone(good[part], camera[part])
    camera.rotateRight(1e-5)
  })
}
