import { useEffect, useState } from 'react'
import { API, type GroundStation } from '../api'
import type { PassPrediction } from '../UpcomingPasses'

/** Predicts the selected satellite's passes over the active observer for 24 hours from the simulation time. */
export function usePassPredictions({ selectedId, groundStation, dataSource, simulationTime }: {
  selectedId: number
  groundStation: GroundStation | null
  dataSource: string
  simulationTime: Date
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

  useEffect(() => {
    setPassWindow(null)
    setPassError('')
    if (!observer) {
      setPassLoading(false)
      return
    }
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
        if (!signal.aborted) setPassWindow({ start, end: start + data.hours * 3_600_000, passes: data.passes })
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
  }, [selectedId, observer, passRefresh, dataSource])

  useEffect(() => {
    const at = simulationTime.getTime()
    if (passWindow && !passLoading && (at < passWindow.start || at >= passWindow.end)) {
      setPassWindow(null)
      setPassRefresh((value) => value + 1)
    }
  }, [simulationTime, passWindow, passLoading])

  const refreshPasses = () => setPassRefresh((value) => value + 1)
  return { passWindow, passLoading, passError, refreshPasses }
}

export type PassPredictions = ReturnType<typeof usePassPredictions>
