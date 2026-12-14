import { useState } from 'react'
import { Navigation } from 'lucide-react'
import { StatusMessage } from '../SpacecraftInfo'
import type { GroundStations } from '../observation/useGroundStations'

/** Coordinates are rounded to about 1 km: plenty for pass predictions, and it avoids storing an exact address. */
const PRECISION = 2
const round = (degrees: number) => Number(degrees.toFixed(PRECISION))

const geolocationMessages: Record<number, string> = {
  1: 'Location access was denied. Allow it for this site in your browser settings, or pick a location on the map.',
  2: 'Your location could not be determined. Try again, or pick a location on the map.',
  3: 'Finding your location took too long. Try again, or pick a location on the map.',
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
    navigator.geolocation.getCurrentPosition(async (position) => {
      const latitude = round(position.coords.latitude)
      const longitude = round(position.coords.longitude)
      // Reuse a saved station at the same spot instead of adding a duplicate.
      const existing = groundStations.find((station) => round(station.latitude) === latitude && round(station.longitude) === longitude)
      try {
        if (existing) setGroundStationId(existing.id)
        else await addStation({ name: 'My location', latitude, longitude })
      } catch (e) {
        setMessage(e instanceof Error ? e.message : 'Unable to save your location.')
      } finally {
        setLocating(false)
      }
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
