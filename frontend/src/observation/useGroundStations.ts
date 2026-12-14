import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Cartesian2, Cartographic, type Viewer } from 'cesium'
import { API, type GroundStation } from '../api'

/**
 * Saved observer locations, the active one, the add-station form and picking a location on the map.
 */
export function useGroundStations({ initialStationId, serverEpoch, serverWaiting }: {
  /** The station saved in preferences; '' means none was chosen. */
  initialStationId: number | '' | undefined
  serverEpoch: number
  serverWaiting: boolean
}) {
  const mapPickingRef = useRef(false)
  const mapPickButton = useRef<HTMLButtonElement>(null)
  const stationNameInput = useRef<HTMLInputElement>(null)
  const focusPickedStation = useRef(false)
  const [groundStations, setGroundStations] = useState<GroundStation[]>([])
  const [rawStationsLoading, setStationsLoading] = useState(true)
  const [rawStationsError, setStationsError] = useState('')
  const [stationActionError, setStationActionError] = useState('')
  const [activeGroundStation, setGroundStationId] = useState<number | ''>()
  const groundStationId = activeGroundStation ?? ''
  const [showStationForm, setShowStationForm] = useState(false)
  const [stationName, setStationName] = useState('')
  const [stationLatitude, setStationLatitude] = useState('')
  const [stationLongitude, setStationLongitude] = useState('')
  const [pickingStationLocation, setPickingStationLocation] = useState(false)
  // Requests that fail while the server wakes up run again once it answers, so they read as still loading.
  const stationsError = serverWaiting ? '' : rawStationsError
  const stationsLoading = rawStationsLoading || (serverWaiting && Boolean(rawStationsError))

  useEffect(() => {
    if (showStationForm && focusPickedStation.current && stationNameInput.current) {
      stationNameInput.current.focus()
      focusPickedStation.current = false
    }
  }, [showStationForm, pickingStationLocation])

  useEffect(() => {
    let alive = true
    setStationsLoading(true)
    setStationsError('')
    fetch(`${API}/groundstations`).then(async (response) => {
      if (!response.ok) throw new Error(`Ground station API returned ${response.status}`)
      return await response.json() as GroundStation[]
    }).then((stations) => {
      if (alive) {
        setGroundStations(stations)
        const savedStation = initialStationId
        const availableStation = stations.find((station) => station.id === savedStation)
        setGroundStationId(savedStation === '' ? '' : availableStation?.id ?? stations[0]?.id)
      }
    }).catch(() => { if (alive) setStationsError('Observer locations are unavailable.') })
      .finally(() => { if (alive) setStationsLoading(false) })
    return () => { alive = false }
  }, [initialStationId, serverEpoch])

  /** Fills the add-station form with the globe location under a screen point while picking. */
  const pickStation = (viewer: Viewer, screenPoint: Cartesian2, keyboard = false) => {
    if (!mapPickingRef.current) return
    const point = viewer.camera.pickEllipsoid(screenPoint, viewer.scene.globe.ellipsoid)
    if (!point) return
    const location = Cartographic.fromCartesian(point)
    setStationLatitude((location.latitude * 180 / Math.PI).toFixed(5))
    setStationLongitude((location.longitude * 180 / Math.PI).toFixed(5))
    setStationName((name) => name || 'Map observation point')
    focusPickedStation.current = keyboard
    setShowStationForm(true)
    mapPickingRef.current = false
    setPickingStationLocation(false)
  }

  const setPicking = (picking: boolean) => {
    mapPickingRef.current = picking
    setPickingStationLocation(picking)
  }

  /** Saves a new observer location and makes it the active one. */
  const addStation = async ({ name, latitude, longitude }: { name: string; latitude: number; longitude: number }) => {
    const response = await fetch(`${API}/groundstations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, latitude, longitude, altitude_m: 0, min_elevation_deg: 10 }) })
    if (!response.ok) throw new Error(`Could not save station (${response.status})`)
    const station: GroundStation = await response.json()
    setGroundStations((items) => [...items, station].sort((a,b)=>a.name.localeCompare(b.name)))
    setGroundStationId(station.id)
    return station
  }

  const saveGroundStation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStationActionError('')
    try {
      await addStation({ name: stationName, latitude: Number(stationLatitude), longitude: Number(stationLongitude) })
      setStationName(''); setStationLatitude(''); setStationLongitude(''); setShowStationForm(false)
    } catch (e) { setStationActionError(e instanceof Error ? e.message : 'Unable to save ground station.') }
  }

  const deleteGroundStation = async (stationId: number) => {
    setStationActionError('')
    try {
      const response = await fetch(`${API}/groundstations/${stationId}`, { method: 'DELETE' })
      if (!response.ok) throw new Error(`Could not delete ground station (${response.status})`)
      const remaining = groundStations.filter((station) => station.id !== stationId)
      setGroundStations(remaining)
      if (groundStationId === stationId) setGroundStationId(remaining[0]?.id ?? '')
    } catch (e) { setStationActionError(e instanceof Error ? e.message : 'Unable to delete ground station.') }
  }

  return {
    groundStations, activeGroundStation, groundStationId, setGroundStationId, stationsLoading, stationsError, stationActionError,
    showStationForm, setShowStationForm, stationName, setStationName, stationLatitude, setStationLatitude, stationLongitude, setStationLongitude,
    pickingStationLocation, mapPickingRef, setPicking, pickStation, mapPickButton, stationNameInput,
    addStation, saveGroundStation, deleteGroundStation,
  }
}

export type GroundStations = ReturnType<typeof useGroundStations>
