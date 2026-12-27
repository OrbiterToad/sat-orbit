import { useCallback, useEffect, useRef, useState } from 'react'
import { formatLocalTime } from '../SimulationTimePicker'
import type { SimulationSpeed } from '../preferences'

/** Most real time one tick may add at faster speeds, so waking from sleep at 1 h/s doesn't jump years. */
const maxFastTickMs = 10_000
const motionQuery = '(prefers-reduced-motion: reduce)'

/**
 * The simulation clock: the simulated moment, playback state and speed, and the smooth animation time between ticks.
 * With time simulation off it simply shows the current time: nothing can pause, move or speed it up.
 */
export function useSimulationClock({ initialEnabled, initialTime: linkedTime, initialSpeed }: {
  initialEnabled: boolean
  initialTime: Date | null | undefined
  initialSpeed: SimulationSpeed
}) {
  const [enabled, setEnabledState] = useState(initialEnabled)
  // A moment from an old link needs the time bar to leave it again.
  const initialTime = initialEnabled ? linkedTime : null
  const animationAnchorRef = useRef({ time: Date.now(), wall: performance.now() })
  const playingRef = useRef(true)
  const speedRef = useRef(1)
  const [simulationTime, setSimulationTime] = useState(() => initialTime ?? new Date())
  const [scrubberAnchor, setScrubberAnchor] = useState<number | null>(initialTime?.getTime() ?? null)
  const [wallClock, setWallClock] = useState(() => Date.now())
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia(motionQuery).matches)
  const [isPlaying, setIsPlaying] = useState(() => !initialEnabled || (!reducedMotion && !initialTime))
  const [speed, setSpeed] = useState<SimulationSpeed>(initialEnabled ? initialSpeed : 1)
  playingRef.current = isPlaying && !reducedMotion
  speedRef.current = speed

  useEffect(() => {
    animationAnchorRef.current = { time: simulationTime.getTime(), wall: performance.now() }
  }, [simulationTime, isPlaying, speed, reducedMotion])

  useEffect(() => {
    const preference = window.matchMedia(motionQuery)
    const update = () => {
      setReducedMotion(preference.matches)
      if (preference.matches && enabled) setIsPlaying(false)
    }
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [enabled])

  useEffect(() => {
    let lastTick = Date.now()
    const id = window.setInterval(() => {
      const now = Date.now()
      // Browsers skip ticks while the page is busy or in the background, so add the time that really passed.
      // Counting ticks instead left the clock behind for good, and the badge on "Viewing simulated time".
      const elapsed = speed === 1 ? now - lastTick : Math.min(now - lastTick, maxFastTickMs)
      lastTick = now
      setWallClock(now)
      if (!enabled) setSimulationTime(new Date(now))
      else if (isPlaying) setSimulationTime((current) => new Date(current.getTime() + speed * elapsed))
    }, 1000)
    return () => clearInterval(id)
  }, [enabled, isPlaying, speed])

  const currentAnimationTimestamp = useCallback(() => {
    const anchor = animationAnchorRef.current
    const elapsed = playingRef.current ? performance.now() - anchor.wall : 0
    return anchor.time + elapsed * speedRef.current
  }, [])
  const frameTimeRef = useRef<number | null>(null)
  /** Fixes the time for the map frame about to be drawn. */
  const startFrame = useCallback(() => (frameTimeRef.current = currentAnimationTimestamp()), [currentAnimationTimestamp])
  /**
   * The time of the map's current frame. Everything drawn in one frame must use the same moment: at 1 h/s, Earth and Mars
   * move thousands of kilometres around the Sun in the few milliseconds between two readings of the clock.
   */
  const frameTimestamp = useCallback(() => frameTimeRef.current ?? currentAnimationTimestamp(), [currentAnimationTimestamp])
  const currentAnimationTime = () => new Date(currentAnimationTimestamp())

  const returnToNow = () => {
    setSimulationTime(new Date())
    setScrubberAnchor(null)
    setSpeed(1)
    setIsPlaying(!reducedMotion)
  }
  /** Switching time simulation on starts from the current time, and switching it off goes back there. */
  const setEnabled = (next: boolean) => {
    returnToNow()
    setIsPlaying(true)
    setEnabledState(next)
  }

  const timeOffset = Math.round((simulationTime.getTime() - wallClock) / 1000)
  const viewingSimulatedTime = enabled && (!isPlaying || speed !== 1 || Math.abs(timeOffset) > 3)
  const simulationIsoTime = simulationTime.toISOString()

  return {
    enabled, setEnabled, returnToNow,
    simulationTime, setSimulationTime, scrubberAnchor, setScrubberAnchor, wallClock,
    reducedMotion, isPlaying, setIsPlaying, speed, setSpeed,
    startFrame, frameTimestamp, currentAnimationTime,
    timeBucket: Math.floor(simulationTime.getTime() / 10_000),
    imageryDate: simulationTime.toISOString().slice(0, 10),
    viewingSimulatedTime,
    simulationIsoTime,
    timeLinkParam: viewingSimulatedTime ? simulationIsoTime : null,
    localSimulationTime: formatLocalTime(simulationTime),
  }
}

export type SimulationClock = ReturnType<typeof useSimulationClock>
