import { useEffect, useMemo, useState } from 'react'
import { API } from '../api'
import { withFriendlyNames } from './farNames'
import { useMoonData } from './useMoonData'
import { isFinal, useRetry } from './useRetry'
import { dwarfSystem, MOON_SYSTEMS, PLANET_BODIES } from './planetBodies'
import { siteById } from './surfaceSites'
import { isDeepTarget, type FarTarget } from '../lagrange'
import {
  toFlybys, toHelioSeries, toLocalOrbit, type FlybysResponse,
  type DeepList, type LocalOrbit, type LocalTrajectoryResponse, type DeepTrajectoryResponse, type HelioSeries, type PlanetOrbitsResponse, type PlanetsResponse,
} from '../deepSpace'

/** Real time one window of an orbiter's fine samples must last at the current playback speed to be worth loading. */
const MIN_WINDOW_PLAY_MS = 3000
/** The next window is asked for this much real time before playback reaches the end of the current one. */
const PREFETCH_PLAY_MS = 20_000

const toPlanetSeries = (data: PlanetsResponse): Record<string, { name: string; series: HelioSeries }> =>
  Object.fromEntries(Object.entries(data.planets).map(([key, planet]) => [key, { name: planet.name, series: toHelioSeries({ ...planet, times: planet.times ?? data.times ?? [] }) }]))

/**
 * Deep-space data from JPL Horizons: the registry list, planets (120-day blocks, ±1 year served),
 * full planet orbits and the selected spacecraft's trajectory. Loads once a deep target is chosen
 * or the camera zooms out far enough to want the Sun-centred view. `playbackSpeed` is in simulated seconds
 * per second, 0 while paused.
 */
export function useDeepSpaceData(serverEpoch: number, farTarget: FarTarget | null, simulationTime: Date, showDwarfPlanets: boolean, playbackSpeed: number) {
  const [deepWanted, setDeepWanted] = useState(false)
  const [deepList, setDeepList] = useState<DeepList | null>(null)
  const [deepListError, setDeepListError] = useState('')
  const [deepTrajectories, setDeepTrajectories] = useState<Map<number, { series: HelioSeries; fetchedAt: string; window: string }>>(new Map())
  const [deepPlanets, setDeepPlanets] = useState<Record<string, { name: string; series: HelioSeries }>>({})
  const [deepPlanetsWindow, setDeepPlanetsWindow] = useState('')
  const [planetOrbits, setPlanetOrbits] = useState<PlanetOrbitsResponse['orbits']>({})
  const [deepDataError, setDeepDataError] = useState('')
  const { attempt, retryLater } = useRetry()
  const { attempt: listAttempt, retryLater: retryListLater } = useRetry()

  useEffect(() => {
    let alive = true
    let timer: number | undefined
    const load = async () => {
      try {
        const response = await fetch(`${API}/deep-space/spacecraft`)
        if (!response.ok) throw new Error(`Deep-space list returned ${response.status}`)
        const data = await response.json() as DeepList
        if (!alive) return
        setDeepList({ ...data, spacecraft: withFriendlyNames(data.spacecraft) })
        setDeepListError('')
        if (data.status !== 'ready') timer = window.setTimeout(load, 20_000)
      } catch (error) {
        if (!alive) return
        setDeepListError('The deep-space spacecraft list is unavailable.')
        retryListLater(error)
      }
    }
    void load()
    return () => { alive = false; window.clearTimeout(timer) }
  }, [serverEpoch, listAttempt, retryListLater])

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
          setDeepPlanets(toPlanetSeries(data))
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
          const trajectory = await getJson<DeepTrajectoryResponse>(`${API}/deep-space/spacecraft/${id}/trajectory?at=${at}`)
          if (signal.aborted) return
          setDeepTrajectories((current) => new Map(current).set(id, { series: toHelioSeries(trajectory), fetchedAt: trajectory.fetched_at, window: windowKey }))
        }
      } catch (error) {
        if (signal.aborted) return
        setDeepDataError('JPL Horizons data is temporarily unavailable.')
        retryLater(error)
      }
    }
    void load()
    return () => controller.abort()
    // The loaded data is read as a cache; only activation, the selection, the list or the block trigger loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepActive, deepSelectedId, deepSpacecraftIds, deepBlock, serverEpoch, attempt])

  // Ceres, Makemake and Eris come on their own (Pluto is with the planets), only while they can be seen: with the
  // setting on, or when one of them is the target.
  const targetDwarf = farTarget?.kind === 'planet' ? dwarfSystem(farTarget.planet) : null
  const targetNeedsDwarfs = targetDwarf !== null && targetDwarf !== 'pluto'
  const dwarfsWanted = deepActive && (showDwarfPlanets || targetNeedsDwarfs)
  const [dwarfs, setDwarfs] = useState<{ block: number; planets: typeof deepPlanets; orbits: PlanetOrbitsResponse['orbits'] } | null>(null)
  const [dwarfsFailed, setDwarfsFailed] = useState(false)
  useEffect(() => {
    if (!dwarfsWanted || dwarfs?.block === deepBlock) return
    const controller = new AbortController()
    const at = new Date((deepBlock + 0.5) * 120 * 86_400_000).toISOString()
    setDwarfsFailed(false)
    void (async () => {
      try {
        const response = await fetch(`${API}/deep-space/dwarf-planets?at=${at}`, { signal: controller.signal })
        if (!response.ok) throw new Error(String(response.status))
        const data = await response.json() as PlanetsResponse & PlanetOrbitsResponse
        if (!controller.signal.aborted) setDwarfs({ block: deepBlock, planets: toPlanetSeries(data), orbits: data.orbits })
      } catch (error) {
        // The planets still show without them.
        if (controller.signal.aborted) return
        setDwarfsFailed(true)
        retryLater(error)
      }
    })()
    return () => controller.abort()
    // The target is a dependency so that picking one again retries after a failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dwarfsWanted, targetDwarf, deepBlock, serverEpoch, attempt])

  // Planet orbiters also get fine planet-centred samples, refetched as the time nears either end of the window.
  // The current window, and during playback the one after it.
  const [localWindows, setLocalWindows] = useState<LocalOrbit[]>([])
  const [deepLocalFailed, setDeepLocalFailed] = useState<{ id: number; block: number; attempt: number; missing: boolean } | null>(null)
  const orbiterPlanet = deepList?.spacecraft.find((item) => item.id === deepSelectedId)?.classification.match(/^planet-orbiter:(\w+)$/)?.[1] ?? null
  const now = simulationTime.getTime()
  const coversNow = ({ start, end }: LocalOrbit) => now >= start + (end - start) * 0.1 && now <= end - (end - start) * 0.1
  const ownWindows = localWindows.filter((item) => item.id === deepSelectedId)
  const localLoaded = ownWindows.find(coversNow) ?? ownWindows.find((item) => now >= item.start && now <= item.end) ?? ownWindows[ownWindows.length - 1] ?? null
  const localFresh = Boolean(localLoaded && coversNow(localLoaded))
  const addLocalWindow = (next: LocalOrbit) => setLocalWindows((loaded) => [...loaded.filter((item) => item.id === next.id && item.start !== next.start).slice(-1), next])
  // At high speeds a window is over before the next one could arrive, so loading waits until playback slows down.
  const localTooFast = Math.abs(playbackSpeed) * MIN_WINDOW_PLAY_MS > (localLoaded ? localLoaded.end - localLoaded.start : 86_400_000)
  // A failure holds for ten simulated days, after which the time may be covered again.
  const localBlock = Math.floor(now / (10 * 86_400_000))
  const localFailure = deepLocalFailed?.id === deepSelectedId && deepLocalFailed.block === localBlock ? deepLocalFailed : null
  const localFailed = localFailure?.attempt === attempt || Boolean(localFailure?.missing)
  useEffect(() => {
    if (deepSelectedId === null || !orbiterPlanet || localFresh || localTooFast || localFailed) return
    const controller = new AbortController()
    const id = deepSelectedId
    void (async () => {
      try {
        const response = await fetch(`${API}/deep-space/spacecraft/${id}/local-trajectory?at=${new Date(now).toISOString()}`, { signal: controller.signal })
        if (!response.ok) throw new Error(String(response.status))
        const data = await response.json() as LocalTrajectoryResponse
        if (!controller.signal.aborted) addLocalWindow(toLocalOrbit(data))
      } catch (error) {
        // Without fine samples the view stays on the planet.
        if (controller.signal.aborted) return
        setDeepLocalFailed({ id, block: localBlock, attempt, missing: isFinal(error) })
        retryLater(error)
      }
    })()
    return () => controller.abort()
    // The current time is read when a fetch is needed; localFresh says when that is. A window that was already over
    // when it arrived leaves localFresh false, so its arrival (localWindows) triggers the next one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepSelectedId, orbiterPlanet, localFresh, localTooFast, localFailed, localWindows, serverEpoch])
  // During playback, fetch the next window ahead of time, so a slow answer doesn't leave the craft without its orbit.
  const nextAt = localLoaded && localFresh && !localTooFast && playbackSpeed !== 0 && !ownWindows.some((item) => item.end > localLoaded.end) &&
    now + Math.abs(playbackSpeed) * PREFETCH_PLAY_MS > localLoaded.end ? localLoaded.end : null
  useEffect(() => {
    if (nextAt === null || deepSelectedId === null) return
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await fetch(`${API}/deep-space/spacecraft/${deepSelectedId}/local-trajectory?at=${new Date(nextAt).toISOString()}`, { signal: controller.signal })
        if (!response.ok) return
        const data = await response.json() as LocalTrajectoryResponse
        if (!controller.signal.aborted) addLocalWindow(toLocalOrbit(data))
      } catch {
        // The request above asks again once the current window runs out.
      }
    })()
    return () => controller.abort()
  }, [deepSelectedId, nextAt])
  /** True while a planet orbiter's fine samples are still loading for the first time. */
  const deepLocalPending = Boolean(orbiterPlanet) && !localLoaded && !localTooFast && !localFailed
  /** Horizons doesn't know the planet orbiter's orbit at this time, only which planet it is at. */
  const deepLocalMissing = Boolean(orbiterPlanet) && !localFresh && Boolean(localFailure?.missing)

  // Cruise spacecraft get fine planet-centred samples for close passes by planets, per 120-day block.
  const [flybys, setFlybys] = useState<{ id: number; block: number; list: LocalOrbit[] } | null>(null)
  const cruising = deepList?.spacecraft.find((item) => item.id === deepSelectedId)?.classification === 'deep-space'
  useEffect(() => {
    if (deepSelectedId === null || !cruising || (flybys?.id === deepSelectedId && flybys.block === deepBlock)) return
    const controller = new AbortController()
    const id = deepSelectedId
    const block = deepBlock
    const at = new Date((block + 0.5) * 120 * 86_400_000).toISOString()
    void (async () => {
      try {
        const response = await fetch(`${API}/deep-space/spacecraft/${id}/flybys?at=${at}`, { signal: controller.signal })
        if (!response.ok) throw new Error(String(response.status))
        const data = await response.json() as FlybysResponse
        if (!controller.signal.aborted) setFlybys({ id, block, list: toFlybys(data) })
      } catch (error) {
        // Without flyby samples the daily path is still shown.
        if (controller.signal.aborted) return
        if (isFinal(error)) setFlybys({ id, block, list: [] })
        else retryLater(error)
      }
    })()
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepSelectedId, cruising, deepBlock, serverEpoch, attempt])
  // During a pass the spacecraft is drawn around the planet, like a planet orbiter.
  const flyby = flybys?.id === deepSelectedId ? flybys.list.find((item) => now >= item.start && now <= item.end) ?? null : null

  // The moons of Mars, Jupiter, Saturn and Pluto load, one planet at a time, once the camera nears one of those planets (setMoonsWanted, from the view loop),
  // or when the target is one of them, their moon, or a spacecraft or site there.
  const [moonsWanted, setMoonsWanted] = useState<string | null>(null)
  const systemOf = (key: string | undefined) => key && (PLANET_BODIES[key]?.parent ?? key)
  const targetSystem = farTarget?.kind === 'planet' ? systemOf(farTarget.planet)
    : farTarget?.kind === 'site' ? systemOf(siteById(farTarget.site)?.body)
    : systemOf(orbiterPlanet ?? flyby?.planet ?? undefined)
  const { moonsLocal, moonsHelio, moonsLoading } = useMoonData(
    deepActive ? (targetSystem && MOON_SYSTEMS.includes(targetSystem) ? targetSystem : moonsWanted) : null, simulationTime, deepPlanets, serverEpoch)
  const allPlanets = useMemo(() => ({ ...deepPlanets, ...dwarfs?.planets, ...moonsHelio }), [deepPlanets, dwarfs, moonsHelio])
  const allOrbits = useMemo(() => ({ ...planetOrbits, ...dwarfs?.orbits }), [planetOrbits, dwarfs])

  return {
    setDeepWanted, deepActive, deepList, deepListError, deepTrajectories, deepPlanets: allPlanets, planetOrbits: allOrbits,
    deepDataError: deepDataError || (targetNeedsDwarfs && dwarfsFailed ? 'JPL Horizons data is temporarily unavailable.' : ''), deepBlock, deepSelectedId,
    deepLocal: localLoaded ?? flyby, deepLocalPending, deepLocalMissing, orbiterPlanet, setMoonsWanted, moonsLocal, moonsLoading,
    planetsLoading: deepActive && deepPlanetsWindow !== String(deepBlock),
  }
}

export type DeepSpaceData = ReturnType<typeof useDeepSpaceData>
