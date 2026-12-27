import type { KeyboardEvent } from 'react'
import { Cartesian2, SceneMode, type Viewer } from 'cesium'
import { zoomDistance } from './zoomDistance'

type MapKeyActions = {
  /** Whether the visitor is picking an observer location on the map. */
  picking: boolean
  onCancelPick: () => void
  onPickCenter: (viewer: Viewer, center: Cartesian2) => void
  /** Plus is about to zoom in. */
  onZoomIn: () => void
  /** The camera was moved by keyboard. */
  onMove: (zooming: boolean) => void
}

/** Arrow keys move the map, plus and minus zoom, and Enter or Escape finish location picking. */
export function handleMapKeys(event: KeyboardEvent<HTMLDivElement>, viewer: Viewer | null, actions: MapKeyActions) {
  if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return
  if (!viewer) return
  const { camera, scene } = viewer
  const zooming = ['+', '=', '-'].includes(event.key)
  if (zooming && event.key !== '-') actions.onZoomIn()
  const flat = scene.mode === SceneMode.SCENE2D
  const distance = Math.max(1_000, zoomDistance(camera) * 0.12)
  switch (event.key) {
    case 'ArrowLeft': flat ? camera.moveLeft(distance) : camera.rotateLeft(0.08); break
    case 'ArrowRight': flat ? camera.moveRight(distance) : camera.rotateRight(0.08); break
    case 'ArrowUp': flat ? camera.moveUp(distance) : camera.rotateUp(0.08); break
    case 'ArrowDown': flat ? camera.moveDown(distance) : camera.rotateDown(0.08); break
    case '+': case '=': camera.zoomIn(distance); break
    case '-': camera.zoomOut(distance); break
    case 'Escape':
      if (!actions.picking) return
      actions.onCancelPick()
      event.preventDefault()
      return
    case 'Enter':
      if (!actions.picking) return
      actions.onPickCenter(viewer, new Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2))
      event.preventDefault()
      return
    default: return
  }
  event.preventDefault()
  actions.onMove(zooming)
  scene.requestRender()
}
