import { useEffect, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { API, type CatalogueFreshness } from '../api'
import type { Satellite as CatalogueSatellite } from '../satelliteSearch'

/** Loads the satellite catalogue for the chosen data source, refreshes it hourly and keeps the selection valid. */
export function useCatalogue({ dataSource, serverEpoch, serverWaiting, pendingSharedId, setSelectedId }: {
  dataSource: string
  serverEpoch: number
  serverWaiting: boolean
  /** A satellite ID from a shared link that has not been checked against the catalogue yet. */
  pendingSharedId: MutableRefObject<number | undefined>
  setSelectedId: Dispatch<SetStateAction<number>>
}) {
  const [satellites, setSatellites] = useState<CatalogueSatellite[]>([])
  const [catalogueFreshness, setCatalogueFreshness] = useState<CatalogueFreshness | null>(null)
  const [rawCatalogLoading, setCatalogLoading] = useState(true)
  const [rawCatalogError, setCatalogError] = useState('')
  const [catalogNotice, setCatalogNotice] = useState('')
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
        if (!response.ok) throw new Error(`Satellite catalogue returned ${response.status}`)
        const payload: CatalogueSatellite[] | { satellites: CatalogueSatellite[]; freshness: CatalogueFreshness } = await response.json()
        const data = Array.isArray(payload) ? payload : payload.satellites
        if (!signal.aborted) {
          setSatellites(data)
          setCatalogueFreshness(Array.isArray(payload) ? null : payload.freshness)
          setCatalogError('')
          const linkedId = pendingSharedId.current
          if (linkedId !== undefined) {
            if (!data.some((item) => item.id === linkedId)) {
              setCatalogNotice(`Satellite NORAD ${linkedId} from the shared link is unavailable in this catalogue.`)
            }
            pendingSharedId.current = undefined
          }
          setSelectedId((id) => data.length && !data.some((item) => item.id === id) ? data[0].id : id)
        }
      } catch {
        if (!signal.aborted) setCatalogError('Satellite catalogue is unavailable.')
      } finally {
        if (!signal.aborted) setCatalogLoading(false)
      }
    }
    loadCatalog()
    const id = window.setInterval(loadCatalog, 60 * 60 * 1000)
    return () => { controller.abort(); clearInterval(id) }
  }, [dataSource, serverEpoch, pendingSharedId, setSelectedId])

  return { satellites, catalogueFreshness, catalogLoading, catalogError, catalogNotice, setCatalogNotice }
}

export type Catalogue = ReturnType<typeof useCatalogue>
