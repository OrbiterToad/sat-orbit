import { useEffect, useLayoutEffect, useRef } from 'react'
import { readView, type View } from './navigation/view'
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
export function useSelectionHistory({ selectedId, farTarget, view, onView, observeId, onObserveId, dataSource, exists, onRestore, sheetSteps, onSheetEntryUsed }: Pick & {
  observeId: number | null | undefined
  onObserveId: (id: number | null) => void
  view: View
  onView: (view: View) => void
  dataSource: DataSource
  /** False for something that turned out not to be there, such as the satellite in a broken link: nothing to go back to. */
  exists: (pick: Pick) => boolean
  onRestore: (pick: Pick) => void
  /** Goes up when the browser has stepped through history for the phone sheet. */
  sheetSteps: number
  /** The open sheet's own history entry became the new pick's, so an open sheet needs another. */
  onSheetEntryUsed: () => void
}) {
  const shown = useRef({ selectedId, farTarget, view })
  const restoring = useRef(false)

  useEffect(() => {
    const url = new URL(window.location.href)
    if (view === 'observe' && observeId !== undefined) {
      setSatelliteLinkParams(url, observeId ?? selectedId, dataSource)
      if (observeId === null) url.searchParams.delete('sat')
    } else setSatelliteLinkParams(url, selectedId, dataSource, farTarget)
    if (view === 'observe') url.searchParams.set('view', view)
    else url.searchParams.delete('view')
    const left = shown.current
    shown.current = { selectedId, farTarget, view }
    const changed = left.view !== view || (view === 'explore' && keyOf(left) !== keyOf(shown.current) && exists(left))
    const push = changed && !restoring.current
    restoring.current = false
    if (!push) {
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
  }, [selectedId, farTarget, view, observeId, dataSource, sheetSteps])

  const latest = useRef({ exists, onRestore, onView, onObserveId })
  latest.current = { exists, onRestore, onView, onObserveId }
  // A layout effect, so this listens before the phone sheet does (window listeners run in the order they were added):
  // the sheet's update would write the current pick over the older address before it is read here.
  useLayoutEffect(() => {
    const popped = () => {
      const destination = readView()
      if (destination !== shown.current.view) {
        restoring.current = true
        latest.current.onView(destination)
      }
      const link = readSatelliteLink()
      if (destination === 'observe') {
        latest.current.onObserveId(link?.id ?? null)
        return
      }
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
