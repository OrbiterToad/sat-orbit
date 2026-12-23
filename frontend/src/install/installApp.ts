import { useSyncExternalStore } from 'react'

/** Chromium's install event; not in TypeScript's DOM types because other browsers don't have it. */
type InstallPromptEvent = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }

/**
 * How this browser can install the site: with its own dialog ('prompt'), by hand from the
 * Share menu ('ios') or browser menu ('android'), already done ('installed'), or not at all (null).
 */
export type InstallWay = 'prompt' | 'ios' | 'android' | 'installed' | null

let promptEvent: InstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

// The event fires once, soon after load, so listen before the About tab is ever opened.
window.addEventListener('beforeinstallprompt', (event) => {
  // Keeps Chrome's own banner away; the About tab offers it instead.
  event.preventDefault()
  promptEvent = event as InstallPromptEvent
  emit()
})
window.addEventListener('appinstalled', () => {
  promptEvent = null
  installed = true
  emit()
})

function runsAsApp() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function installWay(): InstallWay {
  if (runsAsApp()) return null
  if (installed) return 'installed'
  if (promptEvent) return 'prompt'
  // iPads report themselves as Macs, but no Mac has a touchscreen.
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(navigator.userAgent)) return 'android'
  return null
}

export function useInstallWay() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, installWay)
}

/** Opens the browser's install dialog. Each event works only once; the browser sends a new one if it can ask again. */
export async function promptInstall() {
  const event = promptEvent
  if (!event) return
  promptEvent = null
  try { await event.prompt() } finally { emit() }
}

/** Registers the small worker that shows the offline page (public/sw.js). Skipped in dev. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  // After load, so it never competes with the globe for the first download.
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined)
  })
}
