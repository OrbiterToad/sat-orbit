import { useCallback, useEffect, useRef, useState } from 'react'
import { formatLocalTime } from '../SimulationTimePicker'
import type { SimulationSpeed } from '../preferences'

/** Most real time one tick may add at faster speeds, so waking from sleep at 1 day/s doesn't jump decades. */
const maxFastTickMs = 10_000
const motionQuery = '(prefers-reduced-motion: reduce)'

/** The simulation clock: the simulated moment, playback state and speed, and the smooth animation time between ticks. */
export function useSimulationClock(initialTime: Date | null | undefined, initialSpeed: SimulationSpeed) {
  const animationAnchorRef = useRef({ time: Date.now(), wall: performance.now() })
  const playingRef = useRef(true)
  const speedRef = useRef(1)
  const [simulationTime, setSimulationTime] = useState(() => initialTime ?? new Date())
  const [scrubberAnchor, setScrubberAnchor] = useState<number | null>(initialTime?.getTime() ?? null)
  const [wallClock, setWallClock] = useState(() => Date.now())
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia(motionQuery).matches)
  const [isPlaying, setIsPlaying] = useState(() => !reducedMotion && !initialTime)
  const [speed, setSpeed] = useState(initialSpeed)
  playingRef.current = isPlaying && !reducedMotion
  speedRef.current = speed

  useEffect(() => {
    animationAnchorRef.current = { time: simulationTime.getTime(), wall: performance.now() }
  }, [simulationTime, isPlaying, speed, reducedMotion])

  useEffect(() => {
    const preference = window.matchMedia(motionQuery)
    const update = () => {
      setReducedMotion(preference.matches)
      if (preference.matches) setIsPlaying(false)
    }
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    let lastTick = Date.now()
    const id = window.setInterval(() => {
      const now = Date.now()
      // Browsers skip ticks while the page is busy or in the background, so add the time that really passed.
      // Counting ticks instead left the clock behind for good, and the badge on "Viewing simulated time".
      const elapsed = speed === 1 ? now - lastTick : Math.min(now - lastTick, maxFastTickMs)
      lastTick = now
      setWallClock(now)
      if (isPlaying) setSimulationTime((current) => new Date(current.getTime() + speed * elapsed))
    }, 1000)
    return () => clearInterval(id)
  }, [isPlaying, speed])

  const currentAnimationTimestamp = useCallback(() => {
    const anchor = animationAnchorRef.current
    const elapsed = playingRef.current ? performance.now() - anchor.wall : 0
    return anchor.time + elapsed * speedRef.current
  }, [])
  const currentAnimationTime = () => new Date(currentAnimationTimestamp())

  const timeOffset = Math.round((simulationTime.getTime() - wallClock) / 1000)
  const viewingSimulatedTime = !isPlaying || speed !== 1 || Math.abs(timeOffset) > 3
  const simulationIsoTime = simulationTime.toISOString()

  return {
    simulationTime, setSimulationTime, scrubberAnchor, setScrubberAnchor, wallClock,
    reducedMotion, isPlaying, setIsPlaying, speed, setSpeed,
    currentAnimationTimestamp, currentAnimationTime,
    timeBucket: Math.floor(simulationTime.getTime() / 10_000),
    imageryDate: simulationTime.toISOString().slice(0, 10),
    viewingSimulatedTime,
    simulationIsoTime,
    timeLinkParam: viewingSimulatedTime ? simulationIsoTime : null,
    localSimulationTime: formatLocalTime(simulationTime),
  }
}

export type SimulationClock = ReturnType<typeof useSimulationClock>
