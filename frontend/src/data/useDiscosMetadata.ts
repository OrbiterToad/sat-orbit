import { useEffect, useState } from 'react'
import { API } from '../api'
import type { MetadataResponse } from '../SpacecraftInfo'

/** Loads ESA DISCOSweb metadata for the selected satellite. */
export function useDiscosMetadata(selectedId: number, serverEpoch: number, serverWaiting: boolean) {
  const [discosMetadata, setDiscosMetadata] = useState<MetadataResponse | null>(null)
  const [rawDiscosLoading, setDiscosLoading] = useState(true)
  const [rawDiscosError, setDiscosError] = useState('')
  // Requests that fail while the server wakes up run again once it answers, so they read as still loading.
  const discosError = serverWaiting ? '' : rawDiscosError
  const discosLoading = rawDiscosLoading || (serverWaiting && Boolean(rawDiscosError))

  useEffect(() => {
    let alive = true
    setDiscosLoading(true)
    setDiscosError('')
    setDiscosMetadata(null)
    fetch(`${API}/satellites/${selectedId}/metadata`).then(async (response) => {
      if (!response.ok) throw new Error(response.status === 503 ? 'DISCOSweb is not configured or is temporarily unavailable.' : 'ESA metadata is temporarily unavailable.')
      return await response.json() as MetadataResponse
    }).then((data) => { if (alive) setDiscosMetadata(data) }).catch((e) => { if (alive) setDiscosError(e instanceof Error ? e.message : 'Unable to load ESA metadata.') }).finally(() => { if (alive) setDiscosLoading(false) })
    return () => { alive = false }
  }, [selectedId, serverEpoch])

  return { discosMetadata, discosLoading, discosError }
}

export type DiscosMetadata = ReturnType<typeof useDiscosMetadata>
