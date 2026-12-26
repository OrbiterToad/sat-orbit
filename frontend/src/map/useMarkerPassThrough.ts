import { useEffect, useRef } from 'react'
import type { Globe } from './useGlobe'

/**
 * The selected object's marker and label are page elements over the globe's canvas, so they catch the mouse and
 * touches first. This hands scrolls and presses on to the canvas, so zooming, dragging and pinching work there too.
 */
export function useMarkerPassThrough({ globeEl, viewerRef, markerPress }: Globe, onMarkerClick: () => void) {
  const click = useRef(onMarkerClick)
  click.current = onMarkerClick

  useEffect(() => {
    const wrap = globeEl.current?.parentElement
    const canvas = viewerRef.current?.scene.canvas
    if (!wrap || !canvas) return
    const onMarker = (e: Event) => e.target instanceof Element && Boolean(e.target.closest('.spacecraft-marker'))
    const down = (e: PointerEvent) => {
      if (!e.isTrusted) return
      markerPress.current = onMarker(e) ? () => click.current() : null
      // Cesium captures the pointer on its canvas here, so the rest of the press goes there by itself.
      if (markerPress.current) canvas.dispatchEvent(new PointerEvent('pointerdown', e))
    }
    const wheel = (e: WheelEvent) => {
      if (!onMarker(e)) return
      // Cesium zooms towards the last pointer position it saw, which was outside the marker.
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: e.clientX, clientY: e.clientY, pointerType: 'mouse', bubbles: true }))
      if (!canvas.dispatchEvent(new WheelEvent('wheel', e))) e.preventDefault()
    }
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    wrap.addEventListener('pointerdown', down, options)
    wrap.addEventListener('wheel', wheel, { ...options, passive: false })
    return () => {
      controller.abort()
      markerPress.current = null
    }
  }, [globeEl, viewerRef, markerPress])
}
