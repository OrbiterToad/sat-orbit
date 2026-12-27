import { useEffect, useRef, useState } from 'react'
import { API, type SatelliteImages } from '../api'

async function fetchImageResult<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Image lookup returned ${response.status}.`)
  return response.json() as Promise<T>
}

/** Spacecraft photos and imagery, loaded once for each selection when the Images tab first shows it. */
export function useSatelliteImages({ selectedId, dataSource, farImageId, siteName, imageryDate, active }: {
  selectedId: number
  dataSource: string
  /** A far spacecraft whose images replace the Earth satellite's. */
  farImageId: number | null
  /** A landing site (lander or rover) whose images replace the Earth satellite's. */
  siteName: string | null
  imageryDate: string
  /** The Images tab is open on something that has images. */
  active: boolean
}) {
  const imageRequestRef = useRef<AbortController | null>(null)
  const [satelliteImages, setSatelliteImages] = useState<SatelliteImages | null>(null)
  const [imagesLoading, setImagesLoading] = useState(false)
  const [imagesRequested, setImagesRequested] = useState(false)
  /** Whether the current selection's images are loading or loaded; a failed load may run again. */
  const startedRef = useRef(false)
  const [imagesError, setImagesError] = useState('')

  useEffect(() => {
    startedRef.current = false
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
    startedRef.current = true
    setImagesRequested(true)
    setImagesLoading(true)
    setImagesError('')
    setSatelliteImages(null)
    // v=3: browsers keep answers for a day, and older ones have raw code in the captions of Wikimedia photos.
    const at = encodeURIComponent(`${imageryDate}T23:59:59Z`)
    const url = siteName != null ? `${API}/far/sites/images?name=${encodeURIComponent(siteName)}&v=3`
      : farImageId != null ? `${API}/far/spacecraft/${farImageId}/images?v=3`
        : `${API}/satellites/${selectedId}/images?source=${dataSource}&at=${at}&v=3`
    void fetchImageResult<SatelliteImages>(url, signal)
      .then((result) => { if (!signal.aborted) setSatelliteImages(result) })
      .catch(() => {
        if (signal.aborted) return
        startedRef.current = false
        setImagesError('Image sources are unavailable right now.')
      })
      .finally(() => { if (!signal.aborted) setImagesLoading(false) })
  }

  // Opening the tab loads the images, and opening it again after a failure tries once more.
  useEffect(() => {
    if (active && !startedRef.current) loadImages()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, selectedId, dataSource, farImageId, siteName])

  return { satelliteImages, imagesLoading, imagesRequested, imagesError, loadImages }
}

export type SatelliteImageState = ReturnType<typeof useSatelliteImages>
