import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { defaultPreferences } from '../preferences'
import { useRetry } from '../far/useRetry'
import { API, type CatalogueFreshness } from '../api'
import type { Satellite as CatalogueSatellite } from '../satelliteSearch'

/** Loads the satellite catalogue for the chosen data source, refreshes it hourly and keeps the selection valid. */
export function useCatalogue({ dataSource, serverEpoch, serverWaiting, fallbackId, setSelectedId }: {
  dataSource: string
  serverEpoch: number
  serverWaiting: boolean
  /** The satellite to show when the selected one isn't in the catalogue. */
  fallbackId: number
  setSelectedId: Dispatch<SetStateAction<number>>
}) {
  const [satellites, setSatellites] = useState<CatalogueSatellite[]>([])
  const [catalogueFreshness, setCatalogueFreshness] = useState<CatalogueFreshness | null>(null)
  const [rawCatalogLoading, setCatalogLoading] = useState(true)
  const [rawCatalogError, setCatalogError] = useState('')
  const { attempt, retryLater } = useRetry()
  const loadRef = useRef(() => {})
  // Requests that fail while the server wakes up run again once it answers, so they read as still loading.
  const catalogError = serverWaiting ? '' : rawCatalogError
  const catalogLoading = rawCatalogLoading || (serverWaiting && Boolean(rawCatalogError))

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setCatalogLoading(true)
    setCatalogError('')
    setSatellites([])
    setCatalogueFreshness(null)
    const loadCatalog = async () => {
      try {
        const response = await fetch(`${API}/satellites?source=${dataSource}&include_freshness=true`, { signal })
        if (!response.ok) throw new Error(String(response.status))
        const payload: CatalogueSatellite[] | { satellites: CatalogueSatellite[]; freshness: CatalogueFreshness } = await response.json()
        const data = Array.isArray(payload) ? payload : payload.satellites
        if (!signal.aborted) {
          setSatellites(data)
          setCatalogueFreshness(Array.isArray(payload) ? null : payload.freshness)
          setCatalogError('')
          const known = (id: number) => data.some((item) => item.id === id)
          // A link to a satellite that isn't here (BrokenLinkNotice says so) falls back to the last one shown, then the ISS.
          setSelectedId((id) => !data.length || known(id) ? id : [fallbackId, defaultPreferences.selectedId].find(known) ?? data[0].id)
        }
      } catch (error) {
        if (signal.aborted) return
        setCatalogError('Satellite catalogue is unavailable.')
        retryLater(error)
      } finally {
        if (!signal.aborted) setCatalogLoading(false)
      }
    }
    loadRef.current = () => void loadCatalog()
    void loadCatalog()
    const id = window.setInterval(loadCatalog, 60 * 60 * 1000)
    return () => { controller.abort(); clearInterval(id) }
  }, [dataSource, serverEpoch, fallbackId, setSelectedId, retryLater])

  // After a failure, ask again without clearing a list that has loaded before.
  useEffect(() => { if (attempt > 0) loadRef.current() }, [attempt])

  return { satellites, catalogueFreshness, catalogLoading, catalogError }
}

export type Catalogue = ReturnType<typeof useCatalogue>
