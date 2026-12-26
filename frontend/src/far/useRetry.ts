import { useCallback, useEffect, useRef, useState } from 'react'

const RETRY_MS = 30_000

/**
 * Lets a loading effect run again a while after a failure. Put `attempt` in the effect's dependencies and call
 * `retryLater` with the error when a request fails. A 4xx answer (thrown as `Error('404')`) is final, so it isn't retried.
 */
export function useRetry() {
  const [attempt, setAttempt] = useState(0)
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const retryLater = useCallback((error: unknown) => {
    if (isFinal(error)) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAttempt((value) => value + 1), RETRY_MS)
  }, [])
  return { attempt, retryLater }
}

/** True when the server answered that there is nothing to load (4xx), rather than failing. */
export const isFinal = (error: unknown) => error instanceof Error && /^4\d\d$/.test(error.message)
