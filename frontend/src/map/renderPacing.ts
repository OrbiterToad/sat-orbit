import { useEffect, useRef, type MutableRefObject } from 'react'
import { SceneMode } from 'cesium'
import type { Globe } from './useGlobe'

/** Frames per second while playing at 1× and nobody is touching the map: motion is slow, so this looks the same. */
const PLAYING_FPS = 30
/** Frames per second while paused: enough for settings and selections to appear at once. */
const PAUSED_FPS = 10
/** Full frame rate lasts this long after the last pointer, wheel, touch or key input. */
const INTERACTION_MS = 3000

/**
 * Lowers the globe's frame rate when little is moving. Cesium otherwise draws every display frame
 * (60–144 a second) even while paused, which keeps the GPU busy and costs battery and heat.
 * Full rate returns as soon as the person drags, zooms, taps or types, and during camera flights and fast playback.
 */
export function useRenderPacing(globe: Globe, playback: { isPlaying: boolean; speed: number; reducedMotion: boolean },
  /** Whether the Follow camera is flying to the satellite. */
  followFlyingRef: MutableRefObject<boolean>) {
  const { viewerRef, farCameraRef, globeAttempt, globeReady } = globe
  const state = useRef(playback)
  state.current = playback

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !globeReady) return
    let lastInput = performance.now()
    let applied: number | undefined | null = null
    const apply = () => {
      if (viewer.isDestroyed()) return
      const { isPlaying, speed, reducedMotion } = state.current
      const moving = isPlaying && !reducedMotion
      const interacting = performance.now() - lastInput < INTERACTION_MS
      const flying = followFlyingRef.current || farCameraRef.current?.flying || viewer.scene.mode === SceneMode.MORPHING
      const target = interacting || flying || (moving && speed > 1) ? undefined : moving ? PLAYING_FPS : PAUSED_FPS
      if (target !== applied) {
        applied = target
        // Cesium's default is undefined (every display frame); its typings only allow a number.
        viewer.targetFrameRate = target as number
      }
    }
    const onInput = () => {
      lastInput = performance.now()
      apply()
    }
    const events = ['pointerdown', 'pointermove', 'wheel', 'touchstart', 'keydown'] as const
    const onPointerMove = (event: Event) => {
      // Drags and hovering the map (catalogue-dot and star labels follow the mouse) count; moving over the panels doesn't.
      if (event instanceof PointerEvent && event.buttons === 0 && !(event.target instanceof HTMLCanvasElement)) return
      onInput()
    }
    for (const name of events) window.addEventListener(name, name === 'pointermove' ? onPointerMove : onInput, { passive: true, capture: true })
    const timer = window.setInterval(apply, 500)
    // Flights start and end by themselves, often seconds after the last click.
    const stopWatching = viewer.scene.postRender.addEventListener(apply)
    apply()
    return () => {
      for (const name of events) window.removeEventListener(name, name === 'pointermove' ? onPointerMove : onInput, { capture: true })
      window.clearInterval(timer)
      stopWatching()
      if (!viewer.isDestroyed()) viewer.targetFrameRate = undefined as unknown as number
    }
  }, [viewerRef, farCameraRef, followFlyingRef, globeAttempt, globeReady])
}
