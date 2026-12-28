import { useCallback, useEffect, useRef, useState } from 'react'
import { Cartesian3 } from 'cesium'
import { API, type Position } from '../api'
import { interpolateOrbitPosition, sampleAtOrAfter, trajectoryRequest, type OrbitSample, type OrbitTrack } from '../orbitPath'
import type { loadLastSelection } from '../startup'

type TrackingOptions = {
  selectedId: number
  dataSource: string
  lastSelection: ReturnType<typeof loadLastSelection>
  serverEpoch: number
  serverWaiting: boolean
  simulationTime: Date
  timeBucket: number
  /** Playback speed: faster playback loads the path further ahead and the panel's numbers less often. */
  speed: number
  currentAnimationTimestamp: () => number
  /** The page is in the background: once loaded, nothing is kept up to date until it is back. */
  hidden: boolean
  /** A far view is open: the panel's numbers aren't shown, but the path stays current, because the flight back to Earth aims at the satellite. */
  farView: boolean
}

/** Above this speed (simulated seconds per second) the path is loaded well ahead of the clock. */
const fastPlaybackSpeed = 10
/** Wall-clock seconds of fast playback one orbit request should cover. */
const bufferWallSeconds = 20
/** Most samples in one buffered request, the same as a normal path request, so no response grows. */
const bufferMaxSamples = 360
/** Coarsest buffered step, as a fraction of the orbit period, that still draws a smooth orbit. */
const minSamplesPerOrbit = 20
/** From this speed on, the panel's numbers refresh every few seconds instead of on every tick of the clock. */
const fastPositionSpeed = 10
const fastPositionGapMs = 3000
const RETRY_MS = 15_000

/** The server's answer that there is no position at this time, such as before launch: asking again won't help until the time changes. */
class NoPositionError extends Error {}

/**
 * The orbit request for `at`. At normal speeds it is exactly the drawn path. At fast playback it also
 * covers up to the next ~20 s of playback (within 360 samples and the API's 3 days), so the path is redrawn from this buffer
 * instead of asking the server again every second. `historyMs`/`aheadMs` give the drawn part.
 */
function bufferedTrajectoryRequest(at: Date, periodMinutes: number, orbitClass: string, speed: number) {
  const query = trajectoryRequest(at, periodMinutes, orbitClass)
  const minutes = Number(query.get('minutes'))
  const step = Number(query.get('step_seconds'))
  const historyMs = at.getTime() - Date.parse(query.get('at')!)
  const aheadMs = minutes * 60_000 - historyMs
  if (speed <= fastPlaybackSpeed) return { query, historyMs, aheadMs }
  const coarsestStep = Math.max(step, Math.floor(periodMinutes * 60 / minSamplesPerOrbit))
  const bufferMinutes = Math.max(minutes, Math.min(4320, Math.ceil(minutes + speed * bufferWallSeconds / 60), Math.floor(bufferMaxSamples * coarsestStep / 60)))
  const bufferStep = Math.min(coarsestStep, Math.max(step, Math.ceil(bufferMinutes * 60 / bufferMaxSamples)))
  const historySteps = Math.ceil(historyMs / 1000 / bufferStep)
  // Whole steps from a rounded start, so replays of the same stretch reuse the browser's cached answer.
  const start = Math.floor((at.getTime() - historySteps * bufferStep * 1000) / (bufferStep * 1000)) * bufferStep * 1000
  query.set('at', new Date(start).toISOString())
  query.set('minutes', String(bufferMinutes))
  query.set('step_seconds', String(bufferStep))
  return { query, historyMs, aheadMs }
}

/**
 * Loads the selected satellite's predicted position and orbit path as simulation time moves,
 * and interpolates its position between samples for smooth animation.
 */
export function useSatelliteTracking(options: TrackingOptions) {
  const { selectedId, dataSource, lastSelection, serverEpoch, serverWaiting, simulationTime, timeBucket, speed, currentAnimationTimestamp, hidden, farView } = options
  const speedRef = useRef(speed)
  speedRef.current = speed
  const unseenRef = useRef({ hidden, farView })
  unseenRef.current = { hidden, farView }
  const refreshTrackingRef = useRef<(at: Date) => void>(() => {})
  const orbitTrackRef = useRef<OrbitTrack | null>(null)
  const positionRef = useRef<Position | null>(null)
  const [position, setPosition] = useState<Position | null>(null)
  const [rawPositionError, setPositionError] = useState('')
  const [rawOrbitError, setOrbitError] = useState('')
  /** The satellite has no position at this time, so there is nothing to wait for. */
  const [noPosition, setNoPosition] = useState(false)
  const [orbitTrack, setOrbitTrack] = useState<OrbitTrack | null>(null)
  const [attempt, setAttempt] = useState(0)
  // Requests that fail while the server wakes up run again once it answers, so they read as still loading.
  const positionError = serverWaiting ? '' : rawPositionError
  const orbitError = serverWaiting ? '' : rawOrbitError
  orbitTrackRef.current = orbitTrack
  positionRef.current = position
  const orbitKey = `${selectedId}:${dataSource}`

  const satellitePositionAt = useCallback((result: Cartesian3, offsetMs = 0) => {
    const track = orbitTrackRef.current
    const interpolated = track?.key === orbitKey ? interpolateOrbitPosition(track, currentAnimationTimestamp() + offsetMs, result) : null
    if (interpolated || offsetMs) return interpolated
    const position = positionRef.current
    if (position?.satellite_id !== selectedId) return null
    const [x, y, z] = position.ecef_km
    return Cartesian3.fromElements(x * 1000, y * 1000, z * 1000, result)
  }, [currentAnimationTimestamp, orbitKey, selectedId])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setPosition(null)
    setPositionError('')
    setNoPosition(false)
    setOrbitError('')
    setOrbitTrack(null)

    let latestAt: Date
    let positionRequestedAt: Date | undefined
    let orbitRequestedAt: Date | undefined
    let positionPending = false
    let orbitPending = false
    let lastPositionWall = -Infinity
    let positionTimer: number | undefined
    let retryTimer: number | undefined
    // The last session's orbit period lets the path load alongside the first position.
    let orbitDetails: { period: number; category: string } | undefined =
      lastSelection?.id === selectedId && lastSelection.source === dataSource && lastSelection.periodMinutes && lastSelection.category
        ? { period: lastSelection.periodMinutes, category: lastSelection.category } : undefined
    // Everything the last orbit request returned. At fast playback it runs well ahead of the drawn path.
    let buffer: { samples: OrbitSample[]; times: number[]; historyMs: number; aheadMs: number } | undefined
    // The span of the drawn path, and the times within which it stays centred well enough.
    let orbitWindow: { start: number; end: number } | undefined

    /** At this speed half of the upcoming part of a normal path passes every second: draw one revolution as a ring instead. */
    const ringMode = (aheadMs: number) => speedRef.current * 1000 > aheadMs * 0.5

    /** Draws the part of the buffer around `time` that a normal request would have returned. */
    const showSlice = (time: number) => {
      if (!buffer || !orbitDetails) return false
      const { samples, times, historyMs, aheadMs } = buffer
      if (ringMode(aheadMs)) {
        // One revolution from now, redrawn every tick of the clock (each second of playback).
        // One request covers at most 3 days, so an orbit longer than that (MMS takes 84 hours) shows as much as it holds.
        const periodMs = Math.min(orbitDetails.period * 60_000, aheadMs - 2 * (times[1] - times[0]))
        if (time < times[0] - 1 || time + periodMs > times[times.length - 1] + 1) return false
        const first = Math.max(0, sampleAtOrAfter(times, time) - 1)
        const last = Math.min(times.length - 1, sampleAtOrAfter(times, times[first] + periodMs))
        if (last - first < 2) return false
        orbitWindow = { start: time, end: time }
        setOrbitTrack({ key: orbitKey, samples: samples.slice(first, last + 1), times: times.slice(first, last + 1), ring: true })
        return true
      }
      if (time - historyMs < times[0] - 1 || time + aheadMs > times[times.length - 1] + 1) return false
      const first = Math.max(0, sampleAtOrAfter(times, time - historyMs) - 1)
      const last = Math.min(times.length - 1, sampleAtOrAfter(times, time + aheadMs))
      if (last - first < 1) return false
      const sliceTimes = times.slice(first, last + 1)
      const history = Math.max(0, time - sliceTimes[0])
      const ahead = Math.max(0, sliceTimes[sliceTimes.length - 1] - time)
      // Recenter while the displayed track still covers the current time.
      orbitWindow = { start: time - history / 2, end: time + Math.min(history * 0.75, ahead / 4) }
      setOrbitTrack({ key: orbitKey, samples: samples.slice(first, last + 1), times: sliceTimes })
      return true
    }

    const refresh = (at: Date) => {
      if (signal.aborted) return
      latestAt = at
      if (unseenRef.current.hidden && orbitWindow) return
      const fast = speedRef.current >= fastPositionSpeed
      const showsNumbers = !unseenRef.current.farView || !orbitWindow
      if (showsNumbers && !positionPending && positionRequestedAt?.getTime() !== at.getTime()) {
        const wait = fast ? lastPositionWall + fastPositionGapMs - performance.now() : 0
        window.clearTimeout(positionTimer)
        if (wait <= 0) void updatePosition(at)
        else positionTimer = window.setTimeout(() => refresh(latestAt), wait)
      }
      const time = at.getTime()
      const needsOrbit = !orbitWindow || time < orbitWindow.start || time > orbitWindow.end
      if (!orbitDetails || !needsOrbit) return
      if (showSlice(time)) return
      if (!orbitPending && orbitRequestedAt?.getTime() !== time) void updateOrbit(at, orbitDetails)
    }

    /** Asks again after a failure, because a paused clock doesn't. What is already on the map stays there meanwhile. */
    const retrySoon = () => {
      window.clearTimeout(retryTimer)
      retryTimer = window.setTimeout(() => {
        positionRequestedAt = undefined
        orbitRequestedAt = undefined
        refresh(latestAt)
      }, RETRY_MS)
    }

    const updatePosition = async (at: Date) => {
      positionRequestedAt = at
      positionPending = true
      lastPositionWall = performance.now()
      try {
        const response = await fetch(`${API}/satellites/${selectedId}/position?at=${encodeURIComponent(at.toISOString())}&source=${dataSource}`, { signal })
        if (response.status === 422) {
          const { detail } = await response.json() as { detail?: unknown }
          throw new NoPositionError(typeof detail === 'string' ? detail : 'This satellite has no position at this time.')
        }
        if (!response.ok) throw new Error(`Position API returned ${response.status}`)
        const data: Position = await response.json()
        if (signal.aborted) return
        orbitDetails = { period: data.orbital_parameters.orbital_period_minutes, category: data.category }
        setPosition(data)
        setPositionError('')
        setNoPosition(false)
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof NoPositionError) {
          // Take the satellite and its path off the map instead of leaving them where they were at another time.
          orbitDetails = buffer = orbitWindow = orbitRequestedAt = undefined
          setPosition(null)
          setOrbitTrack(null)
          setOrbitError('')
          setNoPosition(true)
          setPositionError(error.message)
        } else {
          setPositionError('Satellite position is unavailable.')
          retrySoon()
        }
      } finally {
        positionPending = false
        refresh(latestAt)
      }
    }

    const updateOrbit = async (at: Date, { period, category }: NonNullable<typeof orbitDetails>) => {
      orbitRequestedAt = at
      orbitPending = true
      try {
        const { query, historyMs, aheadMs } = bufferedTrajectoryRequest(at, period, category, speedRef.current)
        query.set('source', dataSource)
        const response = await fetch(`${API}/satellites/${selectedId}/orbit?${query}`, { signal })
        if (!response.ok) throw new Error('Orbit request failed.')
        const data = await response.json() as { positions: OrbitSample[] }
        // The satellite may have turned out to have no position while its path loaded.
        if (signal.aborted || !orbitDetails) return
        const times = data.positions.map((sample) => Date.parse(sample.timestamp))
        if (times.length < 2 || times.some((time, index) => !Number.isFinite(time) || (index > 0 && time <= times[index - 1]))) {
          throw new Error('Orbit response did not contain a valid path.')
        }
        buffer = { samples: data.positions, times, historyMs, aheadMs }
        if (!showSlice(at.getTime()) && !ringMode(aheadMs)) {
          // The clock moved past this request while it loaded: draw it whole so the path isn't lost.
          // (A ring stays as it was; the next tick asks again.)
          const requestedTime = at.getTime()
          const history = Math.max(0, requestedTime - times[0])
          const ahead = Math.max(0, times[times.length - 1] - requestedTime)
          orbitWindow = { start: requestedTime - history / 2, end: requestedTime + Math.min(history * 0.75, ahead / 4) }
          setOrbitTrack({ key: orbitKey, samples: data.positions, times })
        }
        setOrbitError('')
      } catch {
        if (signal.aborted || !orbitDetails) return
        setOrbitError('Orbital path is unavailable.')
        retrySoon()
      } finally {
        orbitPending = false
        refresh(latestAt)
      }
    }

    refreshTrackingRef.current = refresh
    return () => {
      controller.abort()
      window.clearTimeout(positionTimer)
      window.clearTimeout(retryTimer)
    }
  }, [selectedId, dataSource, orbitKey, lastSelection, serverEpoch, attempt])

  // Without a first position there is nothing to show, so keep asking, also while the simulation is paused.
  const nothingYet = Boolean(rawPositionError) && !position && !noPosition
  useEffect(() => {
    if (!nothingYet) return
    const again = () => setAttempt((value) => value + 1)
    const timer = window.setTimeout(again, RETRY_MS)
    window.addEventListener('online', again)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('online', again)
    }
  }, [nothingYet])

  useEffect(() => {
    refreshTrackingRef.current(simulationTime)
    // Only a new satellite, source, ten-second bucket or server wake-up, another try after a failure, or coming back into view triggers a refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, dataSource, timeBucket, serverEpoch, attempt, hidden, farView])

  return { position, positionError, noPosition, orbitTrack, orbitError, orbitKey, satellitePositionAt }
}
