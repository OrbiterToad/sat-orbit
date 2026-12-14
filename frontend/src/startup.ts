import { useCallback, useEffect, useRef, useState } from 'react'

const API = import.meta.env.VITE_API_BASE_URL || '/api'
const lastSelectionKey = 'sat-orbit.last-selection'

declare global {
  interface Window {
    // Started by an inline script in index.html, before the Cesium bundle downloads.
    __satOrbitHealth?: Promise<boolean>
  }
}

export type ServerState = 'checking' | 'waking' | 'ready' | 'unreachable'

const slowAfterMs = 1500
const attemptTimeoutMs = 10_000
const retryDelayMs = 2500
const giveUpAfterMs = 90_000

async function pingHealth(signal: AbortSignal) {
  const timeout = new AbortController()
  const abort = () => timeout.abort()
  signal.addEventListener('abort', abort)
  const timer = window.setTimeout(abort, attemptTimeoutMs)
  try {
    const response = await fetch(`${API}/health`, { cache: 'no-store', signal: timeout.signal })
    return response.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

/**
 * Waits for the API to answer its health check. Hosted backends can sleep when idle, so the first
 * requests may fail or hang. `epoch` increases whenever the server becomes reachable after a failure
 * or a retry, so data requests that depend on it run again.
 */
export function useServerWakeUp() {
  const [state, setState] = useState<ServerState>('checking')
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const [epoch, setEpoch] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const firstAttempt = useRef(true)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const started = Date.now()
    const retried = !firstAttempt.current
    firstAttempt.current = false
    setStartedAt(started)
    setState('checking')
    const slowTimer = window.setTimeout(() => setState((current) => current === 'checking' ? 'waking' : current), slowAfterMs)
    let retryTimer: number | undefined
    let failed = false

    const check = async (early?: Promise<boolean>) => {
      const ok = early
        ? await Promise.race([early, new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), attemptTimeoutMs))])
        : await pingHealth(signal)
      if (signal.aborted) return
      if (ok) {
        window.clearTimeout(slowTimer)
        setState('ready')
        if (failed || retried) setEpoch((value) => value + 1)
        return
      }
      failed = true
      if (Date.now() - started >= giveUpAfterMs) {
        setState('unreachable')
        return
      }
      setState('waking')
      retryTimer = window.setTimeout(() => void check(), retryDelayMs)
    }

    const early = window.__satOrbitHealth
    window.__satOrbitHealth = undefined
    void check(retried ? undefined : early)
    return () => {
      controller.abort()
      window.clearTimeout(slowTimer)
      window.clearTimeout(retryTimer)
    }
  }, [attempt])

  const retry = useCallback(() => setAttempt((value) => value + 1), [])
  return { state, startedAt, epoch, retry }
}

export type LastSelection = { id: number; source: string; name: string; periodMinutes?: number; category?: string }

/** The last satellite shown, so its name and orbit request are ready before the catalogue loads. */
export function loadLastSelection(): LastSelection | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(lastSelectionKey) ?? 'null')
    if (!value || typeof value !== 'object') return null
    const { id, source, name, periodMinutes, category } = value as Record<string, unknown>
    if (typeof id !== 'number' || typeof source !== 'string' || typeof name !== 'string' || !name) return null
    return {
      id, source, name,
      periodMinutes: typeof periodMinutes === 'number' && periodMinutes > 0 ? periodMinutes : undefined,
      category: typeof category === 'string' ? category : undefined,
    }
  } catch {
    return null
  }
}

export function saveLastSelection(selection: LastSelection) {
  try {
    localStorage.setItem(lastSelectionKey, JSON.stringify(selection))
  } catch {
    // Only the first-load shortcut is lost.
  }
}
