import { useCallback, useEffect, useRef, useState } from 'react'
import { Cartesian3 } from 'cesium'
import { API, type Position } from '../api'
import { interpolateOrbitPosition, trajectoryRequest, type OrbitSample, type OrbitTrack } from '../orbitPath'
import type { loadLastSelection } from '../startup'

type TrackingOptions = {
  selectedId: number
  dataSource: string
  lastSelection: ReturnType<typeof loadLastSelection>
  serverEpoch: number
  serverWaiting: boolean
  simulationTime: Date
  timeBucket: number
  currentAnimationTimestamp: () => number
}

/**
 * Loads the selected satellite's predicted position and orbit path as simulation time moves,
 * and interpolates its position between samples for smooth animation.
 */
export function useSatelliteTracking(options: TrackingOptions) {
  const { selectedId, dataSource, lastSelection, serverEpoch, serverWaiting, simulationTime, timeBucket, currentAnimationTimestamp } = options
  const refreshTrackingRef = useRef<(at: Date) => void>(() => {})
  const orbitTrackRef = useRef<OrbitTrack | null>(null)
  const positionRef = useRef<Position | null>(null)
  const [position, setPosition] = useState<Position | null>(null)
  const [rawPositionError, setPositionError] = useState('')
  const [rawOrbitError, setOrbitError] = useState('')
  const [orbitTrack, setOrbitTrack] = useState<OrbitTrack | null>(null)
  // Requests that fail while the server wakes up run again once it answers, so they read as still loading.
  const positionError = serverWaiting ? '' : rawPositionError
  const orbitError = serverWaiting ? '' : rawOrbitError
  orbitTrackRef.current = orbitTrack
  positionRef.current = position
  const orbitKey = `${selectedId}:${dataSource}`

  const satellitePositionAt = useCallback((result: Cartesian3) => {
    const track = orbitTrackRef.current
    const interpolated = track?.key === orbitKey ? interpolateOrbitPosition(track, currentAnimationTimestamp(), result) : null
    if (interpolated) return interpolated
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
    setOrbitError('')
    setOrbitTrack(null)

    let latestAt: Date
    let positionRequestedAt: Date | undefined
    let orbitRequestedAt: Date | undefined
    let positionPending = false
    let orbitPending = false
    // The last session's orbit period lets the path load alongside the first position.
    let orbitDetails: { period: number; category: string } | undefined =
      lastSelection?.id === selectedId && lastSelection.source === dataSource && lastSelection.periodMinutes && lastSelection.category
        ? { period: lastSelection.periodMinutes, category: lastSelection.category } : undefined
    let orbitWindow: { start: number; end: number } | undefined

    const refresh = (at: Date) => {
      if (signal.aborted) return
      latestAt = at
      if (!positionPending && positionRequestedAt?.getTime() !== at.getTime()) {
        void updatePosition(at)
      }
      const time = at.getTime()
      const needsOrbit = !orbitWindow || time < orbitWindow.start || time > orbitWindow.end
      if (orbitDetails && needsOrbit && !orbitPending && orbitRequestedAt?.getTime() !== time) {
        void updateOrbit(at, orbitDetails)
      }
    }

    const updatePosition = async (at: Date) => {
      positionRequestedAt = at
      positionPending = true
      try {
        const response = await fetch(`${API}/satellites/${selectedId}/position?at=${encodeURIComponent(at.toISOString())}&source=${dataSource}`, { signal })
        if (!response.ok) throw new Error(`Position API returned ${response.status}`)
        const data: Position = await response.json()
        if (signal.aborted) return
        orbitDetails = { period: data.orbital_parameters.orbital_period_minutes, category: data.category }
        setPosition(data)
        setPositionError('')
      } catch {
        if (!signal.aborted) setPositionError('Satellite position is unavailable.')
      } finally {
        positionPending = false
        refresh(latestAt)
      }
    }

    const updateOrbit = async (at: Date, { period, category }: NonNullable<typeof orbitDetails>) => {
      orbitRequestedAt = at
      orbitPending = true
      try {
        const query = trajectoryRequest(at, period, category)
        query.set('source', dataSource)
        const response = await fetch(`${API}/satellites/${selectedId}/orbit?${query}`, { signal })
        if (!response.ok) throw new Error('Orbit request failed.')
        const data = await response.json() as { positions: OrbitSample[] }
        if (signal.aborted) return
        const times = data.positions.map((sample) => Date.parse(sample.timestamp))
        if (times.length < 2 || times.some((time, index) => !Number.isFinite(time) || (index > 0 && time <= times[index - 1]))) {
          throw new Error('Orbit response did not contain a valid path.')
        }
        const requestedTime = at.getTime()
        const history = Math.max(0, requestedTime - times[0])
        const ahead = Math.max(0, times[times.length - 1] - requestedTime)
        // Recenter while the displayed track still covers the current time.
        orbitWindow = {
          start: requestedTime - history / 2,
          end: requestedTime + Math.min(history * 0.75, ahead / 4),
        }
        setOrbitTrack({ key: orbitKey, samples: data.positions, times })
        setOrbitError('')
      } catch {
        if (!signal.aborted) setOrbitError('Orbital path is unavailable.')
      } finally {
        orbitPending = false
        refresh(latestAt)
      }
    }

    refreshTrackingRef.current = refresh
    return () => controller.abort()
  }, [selectedId, dataSource, orbitKey, lastSelection, serverEpoch])

  useEffect(() => {
    refreshTrackingRef.current(simulationTime)
    // Only a new satellite, source, ten-second bucket or server wake-up triggers a refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, dataSource, timeBucket, serverEpoch])

  return { position, positionError, orbitTrack, orbitError, orbitKey, satellitePositionAt }
}
