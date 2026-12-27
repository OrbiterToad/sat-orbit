import { useEffect, useRef, useState } from 'react'
import { useRetry } from '../far/useRetry'
import { API } from '../api'
import type { MetadataResponse } from '../SpacecraftInfo'

const MAX_TRIES = 6

/** Loads ESA DISCOSweb metadata for the selected satellite. */
export function useDiscosMetadata(selectedId: number, serverEpoch: number, serverWaiting: boolean) {
  const [discosMetadata, setDiscosMetadata] = useState<MetadataResponse | null>(null)
  const [rawDiscosLoading, setDiscosLoading] = useState(true)
  const [rawDiscosError, setDiscosError] = useState('')
  const { attempt, retryLater } = useRetry()
  /** Tries in a row for this satellite; without ESA access on the server every one fails, so it stops at some point. */
  const tries = useRef({ id: selectedId, count: 0 })
  // Requests that fail while the server wakes up run again once it answers, so they read as still loading.
  const discosError = serverWaiting ? '' : rawDiscosError
  const discosLoading = rawDiscosLoading || (serverWaiting && Boolean(rawDiscosError))

  useEffect(() => {
    let alive = true
    if (tries.current.id !== selectedId) tries.current = { id: selectedId, count: 0 }
    setDiscosLoading(true)
    setDiscosError('')
    setDiscosMetadata(null)
    fetch(`${API}/satellites/${selectedId}/metadata`).then(async (response) => {
      if (!response.ok) throw new Error(String(response.status))
      return await response.json() as MetadataResponse
    }).then((data) => { if (alive) setDiscosMetadata(data) }).catch((error: unknown) => {
      if (!alive) return
      setDiscosError('ESA metadata is temporarily unavailable.')
      tries.current.count += 1
      if (tries.current.count < MAX_TRIES) retryLater(error)
    }).finally(() => { if (alive) setDiscosLoading(false) })
    return () => { alive = false }
  }, [selectedId, serverEpoch, attempt, retryLater])

  return { discosMetadata, discosLoading, discosError }
}

export type DiscosMetadata = ReturnType<typeof useDiscosMetadata>
