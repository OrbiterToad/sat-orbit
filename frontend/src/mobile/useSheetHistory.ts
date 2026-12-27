import { useCallback, useEffect, useRef, useState } from 'react'
import { isPhoneLayout } from './phoneLayout'

/** Whether the current history entry is the one the open sheet added. */
export const onSheetEntry = () => Boolean((window.history.state as { sheet?: boolean } | null)?.sheet)

/**
 * Lets a phone's Back button close the open sheet instead of leaving the site: opening it adds a history entry,
 * and closing it any other way takes that entry off again.
 * Returns a count that goes up whenever the browser has stepped through history, which also brings back an older address,
 * and a function to call after something else took over the sheet's entry (see useSelectionHistory).
 */
export function useSheetHistory(open: boolean, onChange: (open: boolean) => void) {
  const [steps, setSteps] = useState(0)
  const openRef = useRef(open)
  openRef.current = open
  /** Our own step back is on its way; the browser answers it with a popstate event. */
  const leaving = useRef(false)

  useEffect(() => {
    if (leaving.current) return
    if (open && !onSheetEntry() && isPhoneLayout()) {
      window.history.pushState({ ...window.history.state, sheet: true }, '')
    } else if (!open && onSheetEntry()) {
      // A pick that closes the sheet turns this entry into its own, in this same update, so wait for that first.
      const timer = window.setTimeout(() => {
        if (!onSheetEntry()) return
        leaving.current = true
        window.history.back()
      })
      return () => window.clearTimeout(timer)
    }
  }, [open, steps])

  useEffect(() => {
    const popped = () => {
      // After our own step back, the effect above puts the entry on again if the sheet was reopened meanwhile.
      if (leaving.current) leaving.current = false
      else if (openRef.current !== onSheetEntry()) onChange(onSheetEntry())
      setSteps((count) => count + 1)
    }
    window.addEventListener('popstate', popped)
    return () => window.removeEventListener('popstate', popped)
  }, [onChange])

  const entryUsed = useCallback(() => setSteps((count) => count + 1), [])
  return [steps, entryUsed] as const
}
