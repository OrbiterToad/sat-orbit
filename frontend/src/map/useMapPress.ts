import { useEffect, useRef } from 'react'
import { Cartesian2 } from 'cesium'
import type { Globe } from './useGlobe'

/** Leave pointer events with Cesium so dragging and pinching still work. */
export function useMapPress({ globeEl, viewerRef, contextPress }: Globe,
  prepare: (position: Cartesian2, marker: boolean) => () => void, dismiss: () => void) {
  const callbacks = useRef({ prepare, dismiss })
  callbacks.current = { prepare, dismiss }

  useEffect(() => {
    const map = globeEl.current
    const wrap = map?.parentElement
    const canvas = viewerRef.current?.scene.canvas
    if (!map || !wrap || !canvas) return
    let press: { id: number; x: number; y: number; open: () => void; timer?: number } | null = null
    const cancel = () => {
      window.clearTimeout(press?.timer)
      press = null
    }
    const isMap = (target: EventTarget | null) => target === canvas || (target instanceof Element && target.closest('.spacecraft-marker'))
    const down = (e: PointerEvent) => {
      cancel()
      contextPress.current = false
      if (!e.isPrimary || !isMap(e.target)) return
      const touch = e.pointerType === 'touch'
      if (!touch && e.button !== 2) return
      const { left, top } = canvas.getBoundingClientRect()
      // Capture the object now, before it moves away during the hold.
      const open = callbacks.current.prepare(new Cartesian2(e.clientX - left, e.clientY - top), e.target !== canvas)
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, open }
      if (touch) press.timer = window.setTimeout(() => {
        contextPress.current = true
        open()
        press = null
      }, 550)
    }
    const move = (e: PointerEvent) => {
      if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > (press.timer ? 9 : 4)) cancel()
    }
    const up = (e: PointerEvent) => {
      move(e)
      if (press?.id !== e.pointerId) return
      if (!press.timer && e.button === 2) press.open()
      cancel()
    }
    const prevent = (e: Event) => {
      if (isMap(e.target)) e.preventDefault()
    }
    const click = (e: MouseEvent) => {
      // Touch release can synthesize a click on a newly mounted row under the finger.
      if (contextPress.current && e.detail !== 0) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
      e.preventDefault()
      const center = new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2)
      const { left, top } = canvas.getBoundingClientRect()
      const marker = document.elementFromPoint(left + center.x, top + center.y)?.closest('.spacecraft-marker')
      callbacks.current.prepare(center, Boolean(marker))()
    }
    // The marker sits over the canvas, so scrolling on it has to be passed on for the map to zoom.
    const passWheel = (e: WheelEvent) => {
      if (e.target === canvas || !isMap(e.target)) return
      // Cesium zooms towards the last pointer position it saw, which was outside the marker.
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: e.clientX, clientY: e.clientY, pointerType: 'mouse', bubbles: true }))
      if (!canvas.dispatchEvent(new WheelEvent('wheel', e))) e.preventDefault()
    }
    const reset = () => { cancel(); callbacks.current.dismiss() }
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    wrap.addEventListener('pointerdown', down, options)
    window.addEventListener('pointermove', move, options)
    window.addEventListener('pointerup', up, options)
    window.addEventListener('pointercancel', cancel, options)
    wrap.addEventListener('contextmenu', prevent, options)
    wrap.addEventListener('click', click, options)
    map.addEventListener('keydown', key, options)
    window.addEventListener('blur', reset, { signal: controller.signal })
    window.addEventListener('resize', reset, options)
    map.addEventListener('wheel', reset, options)
    wrap.addEventListener('wheel', passWheel, { ...options, passive: false })
    return () => {
      controller.abort()
      cancel()
      contextPress.current = false
    }
  }, [globeEl, viewerRef, contextPress])
}
