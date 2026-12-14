const storageKey = 'sat-orbit.preferences'
const previousBasemapKey = 'sat-orbit.basemap-style'

export type DataSource = 'auto' | 'sample' | 'celestrak'

const defaults = {
  selectedId: 25544,
  favoriteIds: [] as number[],
  recentIds: [] as number[],
  dataSource: 'auto' as DataSource,
  follow: true,
  showGroundTrack: false,
  showStars: true,
  showSun: false,
  showMoon: false,
  showCountryLabels: true,
  darkBasemap: false,
  showSatelliteImagery: false,
  use2D: false,
}

type Preferences = typeof defaults

export function loadPreferences(): Preferences {
  const preferences = { ...defaults }
  try {
    preferences.darkBasemap = localStorage.getItem(previousBasemapKey) === 'dark'
    const raw = localStorage.getItem(storageKey)
    if (!raw) return preferences
    const saved: unknown = JSON.parse(raw)
    if (!saved || typeof saved !== 'object') return preferences
    const values = saved as Record<string, unknown>

    const { selectedId, dataSource } = values
    if (typeof selectedId === 'number' && Number.isSafeInteger(selectedId) && selectedId > 0) {
      preferences.selectedId = selectedId
    }
    for (const key of ['favoriteIds', 'recentIds'] as const) {
      const ids = values[key]
      if (Array.isArray(ids)) {
        preferences[key] = [...new Set(ids.filter((id): id is number =>
          typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
        ))]
      }
    }
    preferences.recentIds = preferences.recentIds.slice(0, 8)
    if (dataSource === 'auto' || dataSource === 'sample' || dataSource === 'celestrak') {
      preferences.dataSource = dataSource
    }
    for (const key of Object.keys(defaults) as (keyof Preferences)[]) {
      const value = values[key]
      if (key !== 'selectedId' && key !== 'dataSource' && key !== 'favoriteIds' && key !== 'recentIds' && typeof value === 'boolean') {
        preferences[key] = value
      }
    }
  } catch {
    // Defaults still work when storage is unavailable or malformed.
  }
  return preferences
}

export function savePreferences(preferences: Preferences) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences))
  } catch {
    // The settings still apply for the current session.
  }
}
