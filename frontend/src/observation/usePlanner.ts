import { useEffect, useRef, useState } from 'react'
import type { FarTarget } from '../lagrange'
import type { Satellite } from '../satelliteSearch'
import type { SimulationClock } from '../timeline/useSimulationClock'
import type { GroundStations } from './useGroundStations'
import { usePassFilters } from './PassFilters'
import { usePassPredictions } from './usePassPredictions'

/** Explore keeps its selection and running clock while the planner looks at another pass. */
export function usePlanner({ observing, selectedId, farTarget, satellites, stations, clock, dataSource, tabOpen, restoreFar }: {
  observing: boolean
  selectedId: number
  farTarget: FarTarget | null
  satellites: Satellite[]
  stations: GroundStations
  clock: SimulationClock
  dataSource: string
  tabOpen: boolean
  restoreFar: (target: FarTarget) => void
}) {
  // Undefined follows Explore, null explicitly waits for an Earth satellite.
  const [id, setId] = useState<number | null>()
  const [instant, setInstant] = useState<Date | null>(null)
  const [rise, setRise] = useState<string | null>(null)
  const scroll = useRef(0)
  const pickingFromFar = useRef<FarTarget | null>(null)
  const filters = usePassFilters()
  const open = observing && !stations.pickingStationLocation
  const targetId = id === undefined ? (farTarget ? null : selectedId) : id
  const target = observing ? satellites.find(item => item.id === targetId) : undefined
  const at = observing ? instant ?? new Date(clock.wallClock) : clock.simulationTime
  const passes = usePassPredictions({
    selectedId: target?.id ?? selectedId,
    groundStation: stations.activeStation, dataSource, simulationTime: at,
    active: observing ? !!target : !farTarget && tabOpen,
  })

  useEffect(() => {
    if (stations.pickingStationLocation || !pickingFromFar.current) return
    restoreFar(pickingFromFar.current)
    pickingFromFar.current = null
  }, [stations.pickingStationLocation, restoreFar])

  const enter = (fromPasses: boolean, star: boolean) => {
    if (star || farTarget) setId(null)
    else if (fromPasses) setId(selectedId)
    setInstant(fromPasses && clock.viewingSimulatedTime ? clock.simulationTime : null)
  }

  return { open, target, at, id, setId, instant, setInstant, rise, setRise, scroll, filters, passes, enter, pickingFromFar }
}
