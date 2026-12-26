import { useEffect, useMemo, useState } from 'react'
import { API } from '../api'
import { isFinal, useRetry } from './useRetry'
import { interpolateHelio, interpolateVelocity, toHelioSeries, type HelioSeries } from '../deepSpace'

// The backend's 10-day blocks count from 2000-01-01; asking for a block's middle gets that block plus 2.5 days each side.
const BLOCK_MS = 10 * 86_400_000
const BLOCK_EPOCH = Date.UTC(2000, 0, 1)

type MoonsResponse = {
  start: string
  end: string
  moons: Record<string, { name: string; planet: string; times: string[]; positions_km: number[][]; velocities_km_s: number[][] }>
}

/** A moon's samples relative to its planet's centre (ecliptic J2000 km, km/s). */
export type MoonSeries = { name: string; planet: string; series: HelioSeries }

/**
 * The large moons of Jupiter and Saturn, and Charon: fine planet-centred samples for a 10-day block (plus margins) around
 * the simulation time, loaded only once they are wanted (near one of those planets, or one of them is picked).
 * Returns them planet-centred, and as heliocentric series built on the planets' own samples, so they can be
 * drawn and targeted like planets.
 */
export function useMoonData(wanted: boolean, simulationTime: Date, planets: Record<string, { name: string; series: HelioSeries }>, serverEpoch: number) {
  const [moons, setMoons] = useState<{ block: number; moons: Record<string, MoonSeries> } | null>(null)
  // The block Horizons has no moons for, so nothing keeps waiting for them.
  const [missingBlock, setMissingBlock] = useState<number | null>(null)
  const { attempt, retryLater } = useRetry()
  const block = Math.floor((simulationTime.getTime() - BLOCK_EPOCH) / BLOCK_MS)

  useEffect(() => {
    if (!wanted || moons?.block === block) return
    const controller = new AbortController()
    const at = new Date(BLOCK_EPOCH + (block + 0.5) * BLOCK_MS).toISOString()
    void (async () => {
      try {
        const response = await fetch(`${API}/deep-space/moons?at=${at}`, { signal: controller.signal })
        if (!response.ok) throw new Error(String(response.status))
        const data = await response.json() as MoonsResponse
        if (controller.signal.aborted) return
        setMoons({
          block,
          moons: Object.fromEntries(Object.entries(data.moons).map(([key, moon]) => [key, { name: moon.name, planet: moon.planet, series: toHelioSeries(moon) }])),
        })
      } catch (error) {
        // Without fine samples the moons stay hidden (Titan keeps its daily path).
        if (controller.signal.aborted) return
        if (isFinal(error)) setMissingBlock(block)
        retryLater(error)
      }
    })()
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, block, serverEpoch, attempt])

  const local = moons?.moons ?? null
  const heliocentric = useMemo(() => {
    const result: Record<string, { name: string; series: HelioSeries }> = {}
    for (const [key, moon] of Object.entries(local ?? {})) {
      const planet = planets[moon.planet]?.series
      if (!planet) continue
      const times: number[] = []
      const positions: number[][] = []
      const velocities: number[][] = []
      moon.series.times.forEach((time, index) => {
        const at = interpolateHelio(planet, time)
        const speed = interpolateVelocity(planet, time)
        if (!at || !speed) return
        const [x, y, z] = moon.series.positions[index]
        const [vx, vy, vz] = moon.series.velocities[index]
        times.push(time)
        positions.push([at[0] + x, at[1] + y, at[2] + z])
        velocities.push([speed[0] + vx, speed[1] + vy, speed[2] + vz])
      })
      if (times.length > 1) result[key] = { name: moon.name, series: { times, positions, velocities } }
    }
    return result
  }, [local, planets])

  return { moonsLocal: local, moonsHelio: heliocentric, moonsLoading: wanted && moons?.block !== block && missingBlock !== block }
}
