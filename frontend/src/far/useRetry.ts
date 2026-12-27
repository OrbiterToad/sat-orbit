import { useCallback, useEffect, useRef, useState } from 'react'

// Soon at first, because a connection that has just come back often drops the first requests, then less often.
const RETRY_MS = [3_000, 10_000, 30_000]
/** After this long without a failure, the waits start short again. */
const CALM_MS = 60_000

/**
 * Lets a loading effect run again a while after a failure, or as soon as a lost connection is back. Put `attempt` in
 * the effect's dependencies and call `retryLater` with the error when a request fails. A 4xx answer (thrown as
 * `Error('404')`) is final, so it isn't retried.
 */
export function useRetry() {
  const [attempt, setAttempt] = useState(0)
  const timer = useRef<number>()
  const failures = useRef({ count: 0, at: 0 })
  const retryNow = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setAttempt((value) => value + 1)
  }, [])
  useEffect(() => {
    const online = () => {
      failures.current.count = 0
      if (timer.current !== undefined) retryNow()
    }
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('online', online)
      window.clearTimeout(timer.current)
      timer.current = undefined
    }
  }, [retryNow])
  const retryLater = useCallback((error: unknown) => {
    // Requests that fail together share one retry.
    if (isFinal(error) || timer.current !== undefined) return
    const now = Date.now()
    const count = now - failures.current.at > CALM_MS ? 0 : failures.current.count
    failures.current = { count: count + 1, at: now }
    timer.current = window.setTimeout(retryNow, RETRY_MS[Math.min(count, RETRY_MS.length - 1)])
  }, [retryNow])
  return { attempt, retryLater }
}

/** True when the server answered that there is nothing to load (4xx), rather than failing. */
export const isFinal = (error: unknown) => error instanceof Error && /^4\d\d$/.test(error.message)
