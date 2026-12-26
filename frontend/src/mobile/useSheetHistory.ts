import { useEffect, useRef, useState } from 'react'
import { isPhoneLayout } from './phoneLayout'

const marked = () => Boolean((window.history.state as { sheet?: boolean } | null)?.sheet)

/**
 * Lets a phone's Back button close the open sheet instead of leaving the site: opening it adds a history entry,
 * and closing it any other way takes that entry off again.
 * Returns a count that goes up whenever the browser has stepped through history, which also brings back an older address.
 */
export function useSheetHistory(open: boolean, onChange: (open: boolean) => void) {
  const [steps, setSteps] = useState(0)
  const openRef = useRef(open)
  openRef.current = open
  /** Our own step back is on its way; the browser answers it with a popstate event. */
  const leaving = useRef(false)

  useEffect(() => {
    if (leaving.current) return
    if (open && !marked() && isPhoneLayout()) {
      window.history.pushState({ ...window.history.state, sheet: true }, '')
    } else if (!open && marked()) {
      leaving.current = true
      window.history.back()
    }
  }, [open, steps])

  useEffect(() => {
    const popped = () => {
      // After our own step back, the effect above puts the entry on again if the sheet was reopened meanwhile.
      if (leaving.current) leaving.current = false
      else if (openRef.current !== marked()) onChange(marked())
      setSteps((count) => count + 1)
    }
    window.addEventListener('popstate', popped)
    return () => window.removeEventListener('popstate', popped)
  }, [onChange])

  return steps
}
