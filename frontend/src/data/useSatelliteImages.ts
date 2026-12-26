import { useEffect, useRef, useState } from 'react'
import { API, type SatelliteImages } from '../api'

async function fetchImageResult<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Image lookup returned ${response.status}.`)
  return response.json() as Promise<T>
}

/** Spacecraft photos and imagery, loaded only on request and reset when the selection changes. */
export function useSatelliteImages({ selectedId, dataSource, farImageId, siteName, imageryDate }: {
  selectedId: number
  dataSource: string
  /** A far spacecraft whose images replace the Earth satellite's. */
  farImageId: number | null
  /** A landing site (lander or rover) whose images replace the Earth satellite's. */
  siteName: string | null
  imageryDate: string
}) {
  const imageRequestRef = useRef<AbortController | null>(null)
  const [satelliteImages, setSatelliteImages] = useState<SatelliteImages | null>(null)
  const [imagesLoading, setImagesLoading] = useState(false)
  const [imagesRequested, setImagesRequested] = useState(false)
  const [imagesError, setImagesError] = useState('')

  useEffect(() => {
    setImagesRequested(false)
    setSatelliteImages(null)
    setImagesLoading(false)
    setImagesError('')
    return () => imageRequestRef.current?.abort()
  }, [selectedId, dataSource, farImageId, siteName])

  const loadImages = () => {
    imageRequestRef.current?.abort()
    const controller = new AbortController()
    imageRequestRef.current = controller
    const { signal } = controller
    setImagesRequested(true)
    setImagesLoading(true)
    setImagesError('')
    setSatelliteImages(null)
    // v=2: browsers keep answers for a day, and older ones are missing every Wikimedia photo.
    const at = encodeURIComponent(`${imageryDate}T23:59:59Z`)
    const url = siteName != null ? `${API}/far/sites/images?name=${encodeURIComponent(siteName)}&v=2`
      : farImageId != null ? `${API}/far/spacecraft/${farImageId}/images?v=2`
        : `${API}/satellites/${selectedId}/images?source=${dataSource}&at=${at}&v=2`
    void fetchImageResult<SatelliteImages>(url, signal)
      .then((result) => { if (!signal.aborted) setSatelliteImages(result) })
      .catch(() => { if (!signal.aborted) setImagesError('Image sources are unavailable. Reload images to try again.') })
      .finally(() => { if (!signal.aborted) setImagesLoading(false) })
  }

  return { satelliteImages, imagesLoading, imagesRequested, imagesError, loadImages }
}

export type SatelliteImageState = ReturnType<typeof useSatelliteImages>
