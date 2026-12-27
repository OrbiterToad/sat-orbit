import { useEffect, useRef, useState } from 'react'

const reloadedForKey = 'sat-orbit.reloaded-for'
const checkEveryMs = 5 * 60_000
const minCheckGapMs = 60_000

/**
 * The script and style files of the release on the server, if it isn't the one running here; null when it is, or when
 * offline. Their names come from their contents, so a push that leaves the site as it was doesn't count as a release.
 */
async function findNewRelease() {
  // The dev server has no release files.
  if (!document.querySelector('script[type="module"][src*="/assets/index-"]')) return null
  try {
    const response = await fetch(window.location.pathname, { cache: 'no-store' })
    if (!response.ok) return null
    const page = new DOMParser().parseFromString(await response.text(), 'text/html')
    const files = (root: Document) => [...root.querySelectorAll('script[src*="/assets/"], link[rel="stylesheet"][href*="/assets/"]')]
      .map((element) => new URL(element.getAttribute('src') ?? element.getAttribute('href') ?? '', window.location.href).href)
    const latest = files(page)
    // This page may hold more files than its release named, as parts loaded later add their own styles.
    const running = new Set(files(document))
    return latest.some((file) => !running.has(file)) ? latest.join(' ') : null
  } catch {
    return null
  }
}

/** Reloads the page. The address already names the selection; a simulated time is added so it survives too. */
export function reloadPage(timeLinkParam: string | null) {
  if (timeLinkParam) {
    const url = new URL(window.location.href)
    url.searchParams.set('at', timeLinkParam)
    window.history.replaceState(window.history.state, '', url)
  }
  window.location.reload()
}

/** Whether a newer release is out. Checks every few minutes while the page is on screen, and on coming back to it. */
export function useNewRelease() {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    if (available) return
    let cancelled = false
    let lastCheck = Date.now()
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < minCheckGapMs) return
      lastCheck = Date.now()
      void findNewRelease().then((release) => { if (release && !cancelled) setAvailable(true) })
    }
    const id = window.setInterval(check, checkEveryMs)
    document.addEventListener('visibilitychange', check)
    return () => {
      cancelled = true
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', check)
    }
  }, [available])
  return available
}

/**
 * A release replaces every script file, so a page opened before it can no longer load the parts it hasn't used yet.
 * Reloads the page if that is what happened. Resolves to false when this is still the current release (or offline).
 */
async function reloadIfReplaced(timeLinkParam: () => string | null) {
  const latest = await findNewRelease()
  if (!latest) return false
  try {
    // Once per release, so a half-updated server can't cause a reload loop.
    if (sessionStorage.getItem(reloadedForKey) === latest) return false
    sessionStorage.setItem(reloadedForKey, latest)
  } catch {
    return false
  }
  reloadPage(timeLinkParam())
  return true
}

/**
 * Handles a part of the app that failed to load after the person asked for it. If a new release is out, the page
 * reloads into it.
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
    void reloadIfReplaced(() => time.current).then((reloading) => { if (!cancelled && !reloading) setUnresolved(true) })
    return () => { cancelled = true }
  }, [failed, picked])

  return unresolved
}
