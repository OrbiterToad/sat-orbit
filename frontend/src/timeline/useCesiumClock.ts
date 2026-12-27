import { useEffect } from 'react'
import { JulianDate } from 'cesium'
import type { Globe } from '../map/useGlobe'

/**
 * Keeps Cesium's own clock on the simulation time. Cesium draws the star background, the Sun, the Moon and
 * the day/night shading from its clock, while the app places everything else at the simulation time. Left on
 * the real time, scrubbing the timeline turned the far views' Earth-centred frame under a fixed sky, so only
 * the stars seemed to move.
 * Its tick also sets the one moment that everything in the coming frame is drawn for.
 */
export function useCesiumClock(globe: Globe, startFrame: () => number) {
  const { viewerRef, globeAttempt, globeReady } = globe
  useEffect(() => {
    const clock = viewerRef.current?.clock
    if (!clock) return
    // Set the time in place on each tick: the tick hands this same object to the frame it is about to draw.
    return clock.onTick.addEventListener(() => {
      JulianDate.fromDate(new Date(startFrame()), clock.currentTime)
    })
  }, [viewerRef, globeAttempt, globeReady, startFrame])
}
