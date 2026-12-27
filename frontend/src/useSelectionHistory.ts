import { useEffect, useLayoutEffect, useRef } from 'react'
import type { FarTarget } from './lagrange'
import type { DataSource } from './preferences'
import { readSatelliteLink, setSatelliteLinkParams } from './SatelliteShare'
import { onSheetEntry } from './mobile/useSheetHistory'

type Pick = { selectedId: number; farTarget: FarTarget | null }
/** An Earth satellite is the pick only while nothing beyond Earth orbit is. */
const keyOf = ({ selectedId, farTarget }: Pick) => farTarget ? JSON.stringify(farTarget) : String(selectedId)

/**
 * Keeps the address on the current pick, with a browser history entry for each one, so Back and Forward
 * step through what was looked at.
 */
export function useSelectionHistory({ selectedId, farTarget, dataSource, exists, onRestore, sheetSteps, onSheetEntryUsed }: Pick & {
  dataSource: DataSource
  /** False for something that turned out not to be there, such as the satellite in a broken link: nothing to go back to. */
  exists: (pick: Pick) => boolean
  onRestore: (pick: Pick) => void
  /** Goes up when the browser has stepped through history for the phone sheet. */
  sheetSteps: number
  /** The open sheet's own history entry became the new pick's, so an open sheet needs another. */
  onSheetEntryUsed: () => void
}) {
  const shown = useRef<Pick>({ selectedId, farTarget })
  const restoring = useRef(false)

  useEffect(() => {
    const url = new URL(window.location.href)
    setSatelliteLinkParams(url, selectedId, dataSource, farTarget)
    const left = shown.current
    shown.current = { selectedId, farTarget }
    const picked = keyOf(left) !== keyOf(shown.current) && !restoring.current && exists(left)
    restoring.current = false
    if (!picked) {
      if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
      return
    }
    const state = { ...window.history.state, sheet: false }
    if (onSheetEntry()) {
      window.history.replaceState(state, '', url)
      onSheetEntryUsed()
    } else window.history.pushState(state, '', url)
    // `exists` only matters at the moment of a pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, farTarget, dataSource, sheetSteps])

  const latest = useRef({ exists, onRestore })
  latest.current = { exists, onRestore }
  // A layout effect, so this listens before the phone sheet does (window listeners run in the order they were added):
  // the sheet's update would write the current pick over the older address before it is read here.
  useLayoutEffect(() => {
    const popped = () => {
      const link = readSatelliteLink()
      if (!link) return
      const pick = { selectedId: link.id ?? shown.current.selectedId, farTarget: link.far }
      if (keyOf(pick) === keyOf(shown.current) || !latest.current.exists(pick)) return
      restoring.current = true
      latest.current.onRestore(pick)
    }
    window.addEventListener('popstate', popped)
    return () => window.removeEventListener('popstate', popped)
  }, [])
}
