import { useEffect, useMemo, useState } from 'react'
import { API } from '../api'
import { isLagrangeTarget, toSeries, type FarTarget, type LagrangeTrajectory, type RotatingSeries } from '../lagrange'
import { toHelioSeries, type DeepTrajectoryResponse, type HelioSeries } from '../deepSpace'
import type { LagrangeData } from './useLagrangeData'
import type { DeepSpaceData } from './useDeepSpaceData'

/** Loaded craft are shown in groups this far apart, because each change rebuilds the whole far scene. */
const SHOW_EVERY_MS = 1500
/** Requests at a time, so opening a far view doesn't fire dozens of trajectory requests at once. */
const PARALLEL = 3

async function loadAll<T>(ids: number[], signal: AbortSignal, url: (id: number) => string, show: (loaded: [number, T][]) => void) {
  const queue = [...ids]
  let loaded: [number, T][] = []
  let shownAt = performance.now()
  const showLoaded = () => {
    if (signal.aborted || !loaded.length) return
    show(loaded)
    loaded = []
    shownAt = performance.now()
  }
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined && !signal.aborted; id = queue.shift()) {
      try {
        const response = await fetch(url(id), { signal })
        if (!response.ok) continue
        const data = await response.json() as T
        loaded.push([id, data])
        if (performance.now() - shownAt >= SHOW_EVERY_MS) showLoaded()
      } catch {
        // A craft without data just gets no dot.
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker))
  showLoaded()
}

/**
 * Trajectories for the catalogue's other far-away spacecraft, so the L1/L2 and deep-space views can show them
 * as faint dots next to the selected one. Only loads while "Catalogue as dots" is on and that view is open,
 * and only for craft the catalogue's filter lists. Deep space covers free-flying probes: planet orbiters and
 * landers would sit on top of their planet's own marker.
 */
export function useFarDots(options: {
  show: boolean
  /** Horizons ids (negative) of the far spacecraft the catalogue currently lists. */
  ids: number[]
  farTarget: FarTarget | null
  lagrange: LagrangeData
  deep: DeepSpaceData
}) {
  const { show, ids, farTarget, lagrange, deep } = options
  const [lagrangeDots, setLagrangeDots] = useState<{ window: string; series: Map<number, RotatingSeries> }>({ window: '', series: new Map() })
  const [deepDots, setDeepDots] = useState<{ window: string; series: Map<number, HelioSeries> }>({ window: '', series: new Map() })
  const wanted = new Set(ids)

  const lagrangeIds = show && isLagrangeTarget(farTarget)
    ? (lagrange.lagrangeList?.spacecraft ?? []).filter((item) => wanted.has(item.id)).map((item) => item.id) : []
  const lagrangeKey = lagrangeIds.join(',')
  const lagrangeWindow = String(lagrange.lagrangeBlock)
  useEffect(() => {
    if (!lagrangeKey) return
    const controller = new AbortController()
    const fresh = lagrangeDots.window === lagrangeWindow
    const missing = lagrangeKey.split(',').map(Number).filter((id) => !fresh || !lagrangeDots.series.has(id))
    if (!missing.length) return
    if (!fresh) setLagrangeDots({ window: lagrangeWindow, series: new Map() })
    // Same window as the selected spacecraft's trajectory (see useLagrangeData).
    const at = new Date((lagrange.lagrangeBlock + 0.5) * 30 * 86_400_000).toISOString()
    void loadAll<LagrangeTrajectory>(missing, controller.signal, (id) => `${API}/lagrange/spacecraft/${id}/trajectory?at=${at}`,
      (loaded) => setLagrangeDots((current) => ({ window: lagrangeWindow, series: new Map([
        ...(current.window === lagrangeWindow ? current.series : []),
        ...loaded.map(([id, data]) => [id, toSeries(data.times, data.rotating_km)] as const),
      ]) })))
    return () => controller.abort()
    // The loaded series are a cache; only new ids or a new window trigger loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lagrangeKey, lagrangeWindow])

  // The deep-space data loads for a deep target or once the camera zooms out to the Sun-centred view.
  const deepOpen = deep.deepActive
  const deepIds = show && deepOpen
    ? (deep.deepList?.spacecraft ?? []).filter((item) => wanted.has(item.id) && item.classification === 'deep-space' && !item.surface).map((item) => item.id) : []
  const deepKey = deepIds.join(',')
  // Same 120-day window as the selected probe's trajectory (see useDeepSpaceData).
  const deepWindow = String(deep.deepBlock)
  useEffect(() => {
    if (!deepKey) return
    const controller = new AbortController()
    const fresh = deepDots.window === deepWindow
    const missing = deepKey.split(',').map(Number).filter((id) => !fresh || !deepDots.series.has(id))
    if (!missing.length) return
    if (!fresh) setDeepDots({ window: deepWindow, series: new Map() })
    const at = new Date((Number(deepWindow) + 0.5) * 120 * 86_400_000).toISOString()
    void loadAll<DeepTrajectoryResponse>(missing, controller.signal, (id) => `${API}/deep-space/spacecraft/${id}/trajectory?at=${at}`,
      (loaded) => setDeepDots((current) => ({ window: deepWindow, series: new Map([
        ...(current.window === deepWindow ? current.series : []),
        ...loaded.map(([id, data]) => [id, toHelioSeries(data)] as const),
      ]) })))
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepKey, deepWindow])

  const pick = <T,>(dots: Map<number, T>, key: string) => new Map(key ? key.split(',').map(Number).flatMap((id) => dots.has(id) ? [[id, dots.get(id) as T] as const] : []) : [])
  // Stable maps, so the far scenes only rebuild when a dot is added or the filter changes.
  const lagrangeOthers = useMemo(() => pick(lagrangeDots.series, lagrangeKey), [lagrangeDots, lagrangeKey])
  const deepOthers = useMemo(() => pick(deepDots.series, deepKey), [deepDots, deepKey])
  return { lagrangeOthers, deepOthers }
}
