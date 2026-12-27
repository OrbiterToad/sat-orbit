import { useEffect, useState } from 'react'
import { API } from '../api'
import { withFriendlyNames } from './farNames'
import { useRetry } from './useRetry'
import {
  isLagrangeTarget, toSeries,
  type FarTarget, type HaloOrbit, type LagrangeClass, type LagrangeList, type LagrangePoints, type LagrangeTrajectory, type RotatingSeries,
} from '../lagrange'

/** The Sun–Earth L1/L2 spacecraft list, the Lagrange points, halo orbits and the selected spacecraft's trajectory from JPL Horizons. */
export function useLagrangeData(serverEpoch: number, farTarget: FarTarget | null, simulationTime: Date) {
  const [lagrangeList, setLagrangeList] = useState<LagrangeList | null>(null)
  const [lagrangeListError, setLagrangeListError] = useState('')
  const [lagrangeTrajectories, setLagrangeTrajectories] = useState<Map<number, { series: RotatingSeries; speeds: RotatingSeries; fetchedAt: string; window: string }>>(new Map())
  const [lagrangePoints, setLagrangePoints] = useState<Partial<Record<LagrangeClass, RotatingSeries>>>({})
  const [lagrangeWindowKey, setLagrangeWindowKey] = useState('')
  const [halos, setHalos] = useState<Partial<Record<LagrangeClass, HaloOrbit>>>({})
  const [lagrangeDataError, setLagrangeDataError] = useState('')
  const { attempt, retryLater } = useRetry()
  const { attempt: listAttempt, retryLater: retryListLater } = useRetry()

  useEffect(() => {
    let alive = true
    let timer: number | undefined
    const load = async () => {
      try {
        const response = await fetch(`${API}/lagrange/spacecraft`)
        if (!response.ok) throw new Error(`Lagrange list returned ${response.status}`)
        const data = await response.json() as LagrangeList
        if (!alive) return
        setLagrangeList({ ...data, spacecraft: withFriendlyNames(data.spacecraft) })
        setLagrangeListError('')
        if (data.status !== 'ready') timer = window.setTimeout(load, 20_000)
      } catch (error) {
        if (!alive) return
        setLagrangeListError('The L1/L2 spacecraft list is unavailable.')
        retryListLater(error)
      }
    }
    void load()
    return () => { alive = false; window.clearTimeout(timer) }
  }, [serverEpoch, listAttempt, retryListLater])

  // Horizons data comes in 30-day blocks; the backend serves ±60 days around each block.
  const lagrangeBlock = Math.floor(simulationTime.getTime() / (30 * 86_400_000))
  const lagrangeSpacecraftIds = lagrangeList?.spacecraft.map((item) => item.id).join(',') ?? ''
  useEffect(() => {
    if (!isLagrangeTarget(farTarget) || !lagrangeList) return
    const controller = new AbortController()
    const { signal } = controller
    const at = new Date((lagrangeBlock + 0.5) * 30 * 86_400_000).toISOString()
    const windowKey = String(lagrangeBlock)
    const getJson = async <T,>(url: string) => {
      const response = await fetch(url, { signal })
      if (!response.ok) throw new Error(String(response.status))
      return await response.json() as T
    }
    const load = async () => {
      setLagrangeDataError('')
      try {
        if (lagrangeWindowKey !== windowKey) {
          const points = await getJson<LagrangePoints>(`${API}/lagrange/points?at=${at}`)
          if (signal.aborted) return
          setLagrangePoints({ L1: toSeries(points.points.L1.times, points.points.L1.rotating_km), L2: toSeries(points.points.L2.times, points.points.L2.rotating_km) })
          setLagrangeWindowKey(windowKey)
        }
        // The simulated loops are only decoration, so the spacecraft doesn't wait for them.
        for (const libration of [1, 2] as const) {
          if (halos[`L${libration}`]) continue
          void getJson<HaloOrbit>(`${API}/lagrange/halo?libr=${libration}`).then((halo) => {
            if (!signal.aborted) setHalos((current) => ({ ...current, [halo.libration_point]: halo }))
          }, () => undefined)
        }
        // Only the selected spacecraft is drawn, so only its trajectory is needed.
        const ids = farTarget.kind === 'spacecraft' ? [farTarget.id] : []
        for (const id of ids) {
          if (lagrangeTrajectories.get(id)?.window === windowKey) continue
          const trajectory = await getJson<LagrangeTrajectory>(`${API}/lagrange/spacecraft/${id}/trajectory?at=${at}`)
          if (signal.aborted) return
          setLagrangeTrajectories((current) => new Map(current).set(id, {
            series: toSeries(trajectory.times, trajectory.rotating_km),
            speeds: toSeries(trajectory.times, trajectory.speed_km_s.map((value) => [value])),
            fetchedAt: trajectory.fetched_at,
            window: windowKey,
          }))
        }
      } catch (error) {
        if (signal.aborted) return
        setLagrangeDataError('JPL Horizons data is temporarily unavailable.')
        retryLater(error)
      }
    }
    void load()
    return () => controller.abort()
    // Trajectories, points and halos are read as a cache; only a new target, list or block triggers loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLagrangeTarget(farTarget), farTarget?.kind === 'spacecraft' ? farTarget.id : null, lagrangeSpacecraftIds, lagrangeBlock, serverEpoch, attempt])

  return { lagrangeList, lagrangeListError, lagrangeTrajectories, lagrangePoints, halos, lagrangeDataError, lagrangeBlock, pointsLoading: lagrangeWindowKey !== String(lagrangeBlock) }
}

export type LagrangeData = ReturnType<typeof useLagrangeData>
