import { useEffect, useState } from 'react'
import { API } from '../api'
import { isDeepTarget, type FarTarget } from '../lagrange'
import {
  toHelioSeries,
  type DeepList, type DeepTrajectoryResponse, type HelioSeries, type PlanetOrbitsResponse, type PlanetsResponse,
} from '../deepSpace'

/**
 * Deep-space data from JPL Horizons: the registry list, planets (120-day blocks, ±1 year served),
 * full planet orbits and the selected spacecraft's trajectory. Loads once a deep target is chosen
 * or the camera zooms out far enough to want the Sun-centred view.
 */
export function useDeepSpaceData(serverEpoch: number, farTarget: FarTarget | null, simulationTime: Date) {
  const [deepWanted, setDeepWanted] = useState(false)
  const [deepList, setDeepList] = useState<DeepList | null>(null)
  const [deepListError, setDeepListError] = useState('')
  const [deepTrajectories, setDeepTrajectories] = useState<Map<number, { series: HelioSeries; fetchedAt: string; window: string }>>(new Map())
  const [deepPlanets, setDeepPlanets] = useState<Record<string, { name: string; series: HelioSeries }>>({})
  const [deepPlanetsWindow, setDeepPlanetsWindow] = useState('')
  const [planetOrbits, setPlanetOrbits] = useState<PlanetOrbitsResponse['orbits']>({})
  const [deepDataError, setDeepDataError] = useState('')

  useEffect(() => {
    let alive = true
    let timer: number | undefined
    const load = async () => {
      try {
        const response = await fetch(`${API}/deep-space/spacecraft`)
        if (!response.ok) throw new Error(String(response.status))
        const data = await response.json() as DeepList
        if (!alive) return
        setDeepList(data)
        setDeepListError('')
        if (data.status !== 'ready') timer = window.setTimeout(load, 20_000)
      } catch {
        if (!alive) return
        setDeepListError('The deep-space spacecraft list is unavailable.')
        timer = window.setTimeout(load, 60_000)
      }
    }
    void load()
    return () => { alive = false; window.clearTimeout(timer) }
  }, [serverEpoch])

  const deepActive = deepWanted || isDeepTarget(farTarget)
  const deepBlock = Math.floor(simulationTime.getTime() / (120 * 86_400_000))
  const deepSpacecraftIds = deepList?.spacecraft.map((item) => item.id).join(',') ?? ''
  const deepSelectedId = farTarget?.kind === 'deep' ? farTarget.id : null
  useEffect(() => {
    if (!deepActive) return
    const controller = new AbortController()
    const { signal } = controller
    const at = new Date((deepBlock + 0.5) * 120 * 86_400_000).toISOString()
    const windowKey = String(deepBlock)
    const getJson = async <T,>(url: string) => {
      const response = await fetch(url, { signal })
      if (!response.ok) throw new Error(String(response.status))
      return await response.json() as T
    }
    const load = async () => {
      setDeepDataError('')
      try {
        if (deepPlanetsWindow !== windowKey) {
          const data = await getJson<PlanetsResponse>(`${API}/deep-space/planets?at=${at}`)
          if (signal.aborted) return
          setDeepPlanets(Object.fromEntries(Object.entries(data.planets).map(([key, planet]) => [key, { name: planet.name, series: toHelioSeries(planet) }])))
          setDeepPlanetsWindow(windowKey)
        }
        if (!Object.keys(planetOrbits).length) {
          const data = await getJson<PlanetOrbitsResponse>(`${API}/deep-space/planets/orbits`)
          if (signal.aborted) return
          setPlanetOrbits(data.orbits)
        }
        const ids = deepSelectedId === null ? [] : [deepSelectedId]
        for (const id of ids) {
          if (deepTrajectories.get(id)?.window === windowKey) continue
          try {
            const trajectory = await getJson<DeepTrajectoryResponse>(`${API}/deep-space/spacecraft/${id}/trajectory?at=${at}`)
            if (signal.aborted) return
            setDeepTrajectories((current) => new Map(current).set(id, { series: toHelioSeries(trajectory), fetchedAt: trajectory.fetched_at, window: windowKey }))
          } catch (error) {
            if (signal.aborted) return
            if (error instanceof Error && error.message === '503') throw error
          }
        }
      } catch {
        if (!signal.aborted) setDeepDataError('JPL Horizons data is temporarily unavailable.')
      }
    }
    void load()
    return () => controller.abort()
    // The loaded data is read as a cache; only activation, the selection, the list or the block trigger loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepActive, deepSelectedId, deepSpacecraftIds, deepBlock])

  return { setDeepWanted, deepList, deepListError, deepTrajectories, deepPlanets, planetOrbits, deepDataError, deepBlock, deepSelectedId }
}

export type DeepSpaceData = ReturnType<typeof useDeepSpaceData>
