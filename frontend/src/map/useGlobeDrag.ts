import { useEffect, useRef } from 'react'
import type { Globe } from './useGlobe'

const DRAG_START_PX = 8

/** Reports when the visitor drags the globe with one finger or the main mouse button. Pinching and scrolling don't count. */
export function useGlobeDrag({ globeEl, viewerRef, globeAttempt }: Globe, onDrag: () => void) {
  const callback = useRef(onDrag)
  callback.current = onDrag

  useEffect(() => {
    // The selected object's marker lies over the canvas and hands its presses on, so listen on what holds both.
    const wrap = globeEl.current?.parentElement
    const canvas = viewerRef.current?.scene.canvas
    if (!wrap || !canvas) return
    const pressed = new Set<number>()
    let start: { id: number; x: number; y: number } | null = null
    const down = (e: PointerEvent) => {
      const onMap = e.target === canvas || (e.target instanceof Element && e.target.closest('.spacecraft-marker'))
      if (!e.isTrusted || !onMap) return
      pressed.add(e.pointerId)
      start = pressed.size === 1 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
    }
    const move = (e: PointerEvent) => {
      if (start?.id !== e.pointerId || Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_START_PX) return
      start = null
      callback.current()
    }
    const up = (e: PointerEvent) => {
      pressed.delete(e.pointerId)
      start = null
    }
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    wrap.addEventListener('pointerdown', down, options)
    window.addEventListener('pointermove', move, options)
    window.addEventListener('pointerup', up, options)
    window.addEventListener('pointercancel', up, options)
    return () => controller.abort()
  }, [globeEl, viewerRef, globeAttempt])
}
