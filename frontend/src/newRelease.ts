import { useEffect, useRef, useState } from 'react'

const reloadedForKey = 'sat-orbit.reloaded-for'
const entryScript = /<script[^>]+src="([^"]*\/assets\/index-[^"]+\.js)"/

/**
 * A release replaces every script file, so a page opened before it can no longer load the parts it hasn't used yet.
 * Reloads the page if that is what happened. Resolves to false when this is still the current release (or offline).
 */
async function reloadIfReplaced(prepare: () => void) {
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src
  if (!running) return false
  try {
    const response = await fetch(window.location.pathname, { cache: 'no-store' })
    const latest = response.ok ? entryScript.exec(await response.text())?.[1] : undefined
    if (!latest) return false
    const latestUrl = new URL(latest, window.location.href).href
    // Once per release, so a half-updated server can't cause a reload loop.
    if (latestUrl === running || sessionStorage.getItem(reloadedForKey) === latestUrl) return false
    sessionStorage.setItem(reloadedForKey, latestUrl)
  } catch {
    return false
  }
  prepare()
  window.location.reload()
  return true
}

/**
 * Handles a part of the app that failed to load after the person asked for it. If a new release is out, the page
 * reloads into it; the address already names the selection, and a simulated time is added so it survives too.
 * Otherwise returns true, for a message with a reload button.
 */
export function useLoadFailure(failed: boolean, picked: boolean, timeLinkParam: string | null) {
  const [unresolved, setUnresolved] = useState(false)
  const time = useRef(timeLinkParam)
  time.current = timeLinkParam

  useEffect(() => {
    setUnresolved(false)
    if (!failed) return
    // Reached by zooming out, the view isn't in the address, so don't reload unasked.
    if (!picked) return setUnresolved(true)
    let cancelled = false
    void reloadIfReplaced(() => {
      if (!time.current) return
      const url = new URL(window.location.href)
      url.searchParams.set('at', time.current)
      window.history.replaceState(window.history.state, '', url)
    }).then((reloading) => { if (!cancelled && !reloading) setUnresolved(true) })
    return () => { cancelled = true }
  }, [failed, picked])

  return unresolved
}
