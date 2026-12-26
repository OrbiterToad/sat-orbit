import { useEffect, useRef, useState } from 'react'
import { API, type GroundStation } from '../api'
import type { PassPrediction } from '../UpcomingPasses'

/** Least real time between automatic reloads. */
const REFRESH_GAP_MS = 5000

/** Predicts the selected satellite's passes over the active observer for 24 hours from the simulation time. */
export function usePassPredictions({ selectedId, groundStation, dataSource, simulationTime, active }: {
  selectedId: number
  groundStation: GroundStation | null
  dataSource: string
  simulationTime: Date
  /** The Observation tab is open; passes are only loaded while someone can see them. */
  active: boolean
}) {
  const [passWindow, setPassWindow] = useState<{
    start: number; end: number; passes: PassPrediction[]
  } | null>(null)
  const [passLoading, setPassLoading] = useState(false)
  const [passError, setPassError] = useState('')
  const [passRefresh, setPassRefresh] = useState(0)

  // The observer's coordinates go with the request; the backend stores no locations.
  const observer = groundStation
    ? new URLSearchParams({ latitude: String(groundStation.latitude), longitude: String(groundStation.longitude), altitude_m: String(groundStation.altitude_m), min_elevation_deg: String(groundStation.min_elevation_deg) }).toString()
    : ''

  // What the loaded window is for, so reopening the tab doesn't load it again.
  const request = `${selectedId}|${observer}|${dataSource}|${passRefresh}`
  const loadedRequest = useRef('')
  const requestedAt = useRef(-Infinity)

  useEffect(() => {
    if (loadedRequest.current === request) return
    loadedRequest.current = ''
    setPassWindow(null)
    setPassError('')
    if (!observer || !active) {
      setPassLoading(false)
      return
    }
    requestedAt.current = performance.now()
    const controller = new AbortController()
    const { signal } = controller
    const loadPasses = async () => {
      setPassLoading(true)
      try {
        const at = encodeURIComponent(simulationTime.toISOString())
        const response = await fetch(`${API}/satellites/${selectedId}/passes?${observer}&at=${at}&hours=24&source=${dataSource}`, { signal })
        if (!response.ok) throw new Error(`Pass prediction returned ${response.status}`)
        const data = await response.json() as { start_time: string; hours: number; passes: PassPrediction[] }
        const start = Date.parse(data.start_time)
        if (signal.aborted) return
        loadedRequest.current = request
        setPassWindow({ start, end: start + data.hours * 3_600_000, passes: data.passes })
      } catch {
        if (!signal.aborted) setPassError('Pass predictions are unavailable. Refresh predictions to try again.')
      } finally {
        if (!signal.aborted) setPassLoading(false)
      }
    }
    void loadPasses()
    return () => controller.abort()
    // The window is re-requested when simulation time leaves it (below), not on every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, active])

  useEffect(() => {
    const at = simulationTime.getTime()
    // Fast playback leaves a 24-hour window within a second or so; don't ask the server again each time.
    if (active && passWindow && !passLoading && performance.now() - requestedAt.current > REFRESH_GAP_MS && (at < passWindow.start || at >= passWindow.end)) {
      setPassWindow(null)
      setPassRefresh((value) => value + 1)
    }
  }, [simulationTime, passWindow, passLoading, active])

  const refreshPasses = () => setPassRefresh((value) => value + 1)
  return { passWindow, passLoading, passError, refreshPasses }
}

export type PassPredictions = ReturnType<typeof usePassPredictions>
