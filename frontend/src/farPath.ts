import { Cartesian3, Matrix4, type PolylineCollection, type Scene } from 'cesium'
import { createPathArrow, createTrackMaterial } from './orbitPath'

const MAX_POINTS = 1500

/**
 * The selected far spacecraft's path, drawn like an Earth satellite's: one line whose past part is dashed,
 * whose colour blends from past to upcoming at the current time, whose ends fade out, and with a
 * direction-of-travel triangle ahead of the spacecraft.
 *
 * The track material treats the line's texture coordinate as time, so the series is resampled at
 * uniform time steps. Positions stay in the scene's local frame (km); `modelMatrix` places them in the world.
 */
export function createFarPath(
  scene: Scene, lines: PolylineCollection, times: number[], interpolate: (time: number) => number[] | null, modelMatrix: Matrix4,
  maxPoints = MAX_POINTS,
) {
  const first = times[0]
  const last = times[times.length - 1]
  const count = Math.max(2, Math.min(maxPoints, times.length * 2))
  const step = (last - first) / (count - 1)
  const uniformTimes: number[] = []
  const local: Cartesian3[] = []
  for (let index = 0; index < count; index++) {
    const time = index === count - 1 ? last : first + index * step
    const km = interpolate(time)
    if (!km) continue
    uniformTimes.push(time)
    local.push(Cartesian3.fromElements(km[0] * 1000, km[1] * 1000, km[2] * 1000))
  }
  const duration = Math.max(1, last - first)
  const material = createTrackMaterial(Math.round(count / 3), 2 / (count - 1))
  const line = lines.add({ positions: local, width: 4, material })
  const arrow = createPathArrow(scene, uniformTimes,
    (index, result) => Matrix4.multiplyByPoint(modelMatrix, local[index], result),
    // Far paths move with their frame, span from thousands of km to hundreds of AU, and their samples are
    // too far apart for a fixed metre offset, so the triangle is placed by screen distance instead.
    { leadTime: 0, moving: true, offset: Number.POSITIVE_INFINITY, minPixels: 34 })
  scene.primitives.add(arrow.collection)

  return {
    line,
    set show(value: boolean) {
      arrow.collection.show = value
    },
    update(time: number) {
      material.uniforms.current = (time - first) / duration
      if (arrow.collection.show) arrow.update(time)
    },
    destroy() {
      if (!scene.isDestroyed()) scene.primitives.remove(arrow.collection)
    },
  }
}

export type FarPath = ReturnType<typeof createFarPath>
