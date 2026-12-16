import { useEffect, useRef } from 'react'
import { API } from '../api'
import type { FarTarget } from '../lagrange'
import type { DetailTab } from '../panels/DetailsPanel'

/**
 * Privacy-friendly usage counts: each feature adds one to a daily total on the
 * backend, at most once per page visit. No cookies, storage or identifiers are
 * used, and nothing is sent when the browser asks not to be tracked.
 * Keep the names in sync with backend/app/services/usage_counts.py.
 */
export type UsageEvent =
  | 'visit' | 'satellite' | 'lagrange' | 'deep_space' | 'planet' | 'landing_site' | 'solar_system'
  | 'images_tab' | 'planets_tab' | 'observation_tab' | 'about_tab'
  | 'ground_station' | 'use_my_location' | 'pass_alert' | 'share_link'
  | 'time_travel' | 'speed' | 'map_2d' | 'star_names' | 'catalogue_dots' | 'walkthrough'

const counted = new Set<UsageEvent>()

export function trackingDeclined() {
  if (typeof navigator === 'undefined') return true
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  return nav.doNotTrack === '1' || nav.globalPrivacyControl === true
}

/** Count a feature once for this page visit. */
export function countUse(event: UsageEvent) {
  if (counted.has(event) || trackingDeclined() || import.meta.env.DEV) return
  counted.add(event)
  // A plain POST with no body or custom headers, so the browser sends no preflight.
  fetch(`${API}/usage/${event}`, { method: 'POST', keepalive: true, credentials: 'omit' }).catch(() => undefined)
}

const farEvents: Record<FarTarget['kind'], UsageEvent> = {
  spacecraft: 'lagrange', point: 'lagrange', deep: 'deep_space', preset: 'solar_system', planet: 'planet', site: 'landing_site',
}
const tabEvents: Partial<Record<DetailTab, UsageEvent>> = {
  images: 'images_tab', planets: 'planets_tab', observation: 'observation_tab', about: 'about_tab',
}

/**
 * Counts what the visitor changes in the app's state: what they open, tabs, time and display settings.
 * Only changes count, so whatever a shared link or saved preference opens with isn't counted.
 */
export function useUsageCounts({ selectedId, farTarget, tab, timeLinkParam, speed, use2D, showStarNames, showCatalogueDots }: {
  selectedId: number
  farTarget: FarTarget | null
  tab: DetailTab
  timeLinkParam: string | null
  speed: number
  use2D: boolean
  showStarNames: boolean
  showCatalogueDots: boolean
}) {
  useEffect(() => { countUse('visit') }, [])
  useCountOnChange(farTarget ? null : 'satellite', selectedId)
  useCountOnChange(farTarget ? farEvents[farTarget.kind] : null, farTarget ? JSON.stringify(farTarget) : null)
  useCountOnChange(tabEvents[tab] ?? null, tab)
  useCountOnChange(timeLinkParam ? 'time_travel' : null, timeLinkParam)
  useCountOnChange('speed', speed)
  useCountOnChange(use2D ? 'map_2d' : null, use2D)
  useCountOnChange(showStarNames ? 'star_names' : null, showStarNames)
  useCountOnChange(showCatalogueDots ? 'catalogue_dots' : null, showCatalogueDots)
}

/** Counts `event` when `value` changes after the first render (a null event counts nothing). */
function useCountOnChange(event: UsageEvent | null, value: unknown) {
  const mounted = useRef(false)
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return }
    if (event) countUse(event)
  // Only a change of value counts; the event name follows from it.
  }, [value])
}
