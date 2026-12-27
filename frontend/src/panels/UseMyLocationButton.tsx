import { useState } from 'react'
import { Navigation } from 'lucide-react'
import { StatusMessage } from '../SpacecraftInfo'
import type { GroundStations } from '../observation/useGroundStations'
import { countUse } from '../usage/usageCounts'

/** Coordinates are rounded to about 10 m, well beyond what pass predictions need. */
const PRECISION = 4
const round = (degrees: number) => Number(degrees.toFixed(PRECISION))

const geolocationMessages: Record<number, string> = {
  1: 'Location access was denied. Allow it for this site in your browser settings, or pick a location on the map.',
  2: 'Your location could not be determined. Try again, or pick a location on the map.',
  3: 'Finding your location took too long. Try again, or pick a location on the map.',
}

/** Readings of one spot differ by some metres each time, and by as much as their own accuracy. */
const SAME_SPOT_M = 200

/** Distance in metres between two nearby points. */
function distance(first: { latitude: number; longitude: number }, second: { latitude: number; longitude: number }) {
  const metresPerDegree = 111_320
  const turn = ((first.longitude - second.longitude + 540) % 360) - 180
  return Math.hypot(first.latitude - second.latitude, turn * Math.cos(first.latitude * Math.PI / 180)) * metresPerDegree
}

/** One tap: read the browser's location and make it the active observation point. */
export function UseMyLocationButton({ stations }: { stations: GroundStations }) {
  const { groundStations, setGroundStationId, addStation, stationsLoading } = stations
  const [locating, setLocating] = useState(false)
  const [message, setMessage] = useState('')
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator && window.isSecureContext

  const useMyLocation = () => {
    if (!supported) {
      setMessage("This browser can't share its location here. Pick a location on the map instead.")
      return
    }
    setLocating(true)
    setMessage('')
    navigator.geolocation.getCurrentPosition((position) => {
      countUse('use_my_location')
      const latitude = round(position.coords.latitude)
      const longitude = round(position.coords.longitude)
      // Reuse a saved station at the same spot instead of adding a duplicate.
      const reach = Math.min(2000, Math.max(SAME_SPOT_M, position.coords.accuracy || 0))
      const [existing] = groundStations.filter((station) => distance(station, { latitude, longitude }) <= reach)
        .sort((first, second) => distance(first, { latitude, longitude }) - distance(second, { latitude, longitude }))
      if (existing) setGroundStationId(existing.id)
      else addStation({ name: 'My location', latitude, longitude })
      setLocating(false)
    }, (error) => {
      setMessage(geolocationMessages[error.code] ?? 'Your location could not be determined.')
      setLocating(false)
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 })
  }

  return <>
    <button type="button" className="map-pick-button use-location-button" disabled={locating || stationsLoading} aria-busy={locating} onClick={useMyLocation}>
      <Navigation size={15}/>{locating ? 'Finding your location…' : 'Use my location'}
    </button>
    {message && <StatusMessage className="use-location-message" message={message} error/>}
  </>
}
