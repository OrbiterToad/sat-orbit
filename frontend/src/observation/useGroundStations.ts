import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Cartesian2, Cartographic, type Viewer } from 'cesium'
import type { GroundStation } from '../api'
import { countUse } from '../usage/usageCounts'

const storageKey = 'sat-orbit.ground-stations'

/** Saved stations stay in this browser only, so visitors never see each other's (often home) locations. */
function loadStations(): GroundStation[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.filter((item): item is GroundStation => typeof item === 'object' && item !== null &&
      Number.isSafeInteger(item.id) && item.id > 0 && typeof item.name === 'string' &&
      [item.latitude, item.longitude, item.altitude_m, item.min_elevation_deg].every(Number.isFinite) &&
      Math.abs(item.latitude) <= 90 && Math.abs(item.longitude) <= 180)
  } catch {
    return []
  }
}

/**
 * Saved observer locations (kept in this browser's localStorage), the active one, the add-station form and picking a location on the map.
 */
export function useGroundStations({ initialStationId }: {
  /** The station saved in preferences; '' means none was chosen. */
  initialStationId: number | '' | undefined
}) {
  const mapPickingRef = useRef(false)
  const mapPickButton = useRef<HTMLButtonElement>(null)
  const stationNameInput = useRef<HTMLInputElement>(null)
  const focusPickedStation = useRef(false)
  const [groundStations, setGroundStations] = useState<GroundStation[]>(loadStations)
  const [stationActionError, setStationActionError] = useState('')
  const [activeGroundStation, setGroundStationId] = useState<number | '' | undefined>(() =>
    initialStationId === '' ? '' : groundStations.find((station) => station.id === initialStationId)?.id ?? groundStations[0]?.id)
  const groundStationId = activeGroundStation ?? ''
  const [showStationForm, setShowStationForm] = useState(false)
  const [stationName, setStationName] = useState('')
  const [stationLatitude, setStationLatitude] = useState('')
  const [stationLongitude, setStationLongitude] = useState('')
  // Passes count from this height above the horizon: 10° clears most trees and buildings.
  const [stationMinElevation, setStationMinElevation] = useState(10)
  const [pickingStationLocation, setPickingStationLocation] = useState(false)
  /** Counts the locations picked on the map, so the form can be brought into view each time. */
  const [pickCount, setPickCount] = useState(0)
  // Stations are read synchronously from this browser, so there is nothing to wait for.
  const stationsLoading = false
  const stationsError = ''

  useEffect(() => {
    if (showStationForm && focusPickedStation.current && stationNameInput.current) {
      stationNameInput.current.focus()
      focusPickedStation.current = false
    }
  }, [showStationForm, pickingStationLocation])

  const updateStations = (stations: GroundStation[]) => {
    setGroundStations(stations)
    try { localStorage.setItem(storageKey, JSON.stringify(stations)) } catch { /* Storage is full or blocked; keep them for this visit. */ }
  }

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
    setPickCount((count) => count + 1)
    mapPickingRef.current = false
    setPickingStationLocation(false)
  }

  const setPicking = useCallback((picking: boolean) => {
    mapPickingRef.current = picking
    setPickingStationLocation(picking)
  }, [])

  /** Saves a new observer location in this browser and makes it the active one. */
  const addStation = ({ name, latitude, longitude, minElevation = 10 }: { name: string; latitude: number; longitude: number; minElevation?: number }) => {
    const station: GroundStation = { id: Math.max(0, ...groundStations.map((item) => item.id)) + 1, name: name.slice(0, 80), latitude, longitude, altitude_m: 0, min_elevation_deg: minElevation }
    updateStations([...groundStations, station].sort((a, b) => a.name.localeCompare(b.name)))
    setGroundStationId(station.id)
    countUse('ground_station')
    return station
  }

  const saveGroundStation = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStationActionError('')
    const latitude = Number(stationLatitude), longitude = Number(stationLongitude), name = stationName.trim()
    if (!name || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      setStationActionError('Enter a name, a latitude from -90 to 90 and a longitude from -180 to 180.')
      return
    }
    addStation({ name, latitude, longitude, minElevation: stationMinElevation })
    setStationName(''); setStationLatitude(''); setStationLongitude(''); setStationMinElevation(10); setShowStationForm(false)
  }

  const deleteGroundStation = (stationId: number) => {
    setStationActionError('')
    const remaining = groundStations.filter((station) => station.id !== stationId)
    updateStations(remaining)
    if (groundStationId === stationId) setGroundStationId(remaining[0]?.id ?? '')
  }

  const activeStation = groundStations.find((station) => station.id === groundStationId) ?? null

  return {
    groundStations, activeGroundStation, activeStation, groundStationId, setGroundStationId, stationsLoading, stationsError, stationActionError,
    showStationForm, setShowStationForm, stationName, setStationName, stationLatitude, setStationLatitude, stationLongitude, setStationLongitude, stationMinElevation, setStationMinElevation,
    pickingStationLocation, mapPickingRef, setPicking, pickStation, mapPickButton, stationNameInput, pickCount,
    addStation, saveGroundStation, deleteGroundStation,
  }
}

export type GroundStations = ReturnType<typeof useGroundStations>
