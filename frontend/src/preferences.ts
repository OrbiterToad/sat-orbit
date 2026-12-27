const storageKey = 'sat-orbit.preferences'
const previousBasemapKey = 'sat-orbit.basemap-style'
/** Saved with the preferences; raise it when the defaults change. Version 2 (2026-12-26): satellite basemap, no country labels or dwarf planets. */
const defaultsVersion = 2

export type DataSource = 'auto' | 'sample' | 'celestrak'
export const simulationSpeeds = [1, 10, 60, 300, 3600] as const
export const speedLabel = (speed: number) => speed === 3600 ? '1 h/s' : `${speed}×`
export type SimulationSpeed = (typeof simulationSpeeds)[number]

export const defaultPreferences = {
  selectedId: 25544,
  favoriteIds: [] as number[],
  recentIds: [] as number[],
  dataSource: 'auto' as DataSource,
  groundStationId: undefined as number | '' | undefined,
  timeSimulation: false,
  simulationSpeed: 1 as SimulationSpeed,
  follow: true,
  showGroundTrack: false,
  showStars: true,
  showStarNames: false,
  showCountryLabels: false,
  darkBasemap: false,
  showSatelliteImagery: true,
  use2D: false,
  showHalos: true,
  showPlanetOrbits: true,
  showDwarfPlanets: false,
  // Renamed from showCatalogueDots when the default became off, so the old saved "on" doesn't carry over.
  catalogueDotsOn: false,
}

type Preferences = typeof defaultPreferences

export function loadPreferences(): Preferences {
  const preferences = { ...defaultPreferences }
  try {
    if (localStorage.getItem(previousBasemapKey) === 'dark') {
      preferences.darkBasemap = true
      preferences.showSatelliteImagery = false
    }
    const raw = localStorage.getItem(storageKey)
    if (!raw) return preferences
    const saved: unknown = JSON.parse(raw)
    if (!saved || typeof saved !== 'object') return preferences
    const values = saved as Record<string, unknown>

    // Every visit saves all settings, chosen or not. Someone whose settings all still match the first defaults
    // never changed them, so they get the new ones; anyone else keeps exactly what they had.
    if (values.defaultsVersion !== defaultsVersion) {
      const first = { showCountryLabels: true, darkBasemap: false, showSatelliteImagery: false, showDwarfPlanets: true }
      const keys = Object.keys(first) as (keyof typeof first)[]
      const untouched = keys.every((key) => (values[key] ?? first[key]) === first[key])
      for (const key of keys) {
        if (untouched) delete values[key]
        else values[key] ??= first[key]
      }
    }

    const { selectedId, dataSource, groundStationId, simulationSpeed } = values
    if (typeof selectedId === 'number' && Number.isSafeInteger(selectedId) && selectedId > 0) {
      preferences.selectedId = selectedId
    }
    for (const key of ['favoriteIds', 'recentIds'] as const) {
      const ids = values[key]
      if (Array.isArray(ids)) {
        // Favorites may also hold far spacecraft, which use their negative JPL Horizons ID.
        preferences[key] = [...new Set(ids.filter((id): id is number =>
          typeof id === 'number' && Number.isSafeInteger(id) && (id > 0 || (key === 'favoriteIds' && id < 0)),
        ))]
      }
    }
    preferences.recentIds = preferences.recentIds.slice(0, 8)
    if (dataSource === 'auto' || dataSource === 'sample' || dataSource === 'celestrak') {
      preferences.dataSource = dataSource
    }
    if (groundStationId === '' || (typeof groundStationId === 'number' && Number.isSafeInteger(groundStationId) && groundStationId > 0)) {
      preferences.groundStationId = groundStationId
    }
    // Speeds above 1 h/s were removed; a saved one becomes the fastest still offered.
    const fastest = simulationSpeeds[simulationSpeeds.length - 1]
    preferences.simulationSpeed = typeof simulationSpeed === 'number' && simulationSpeed > fastest
      ? fastest
      : simulationSpeeds.find((speed) => speed === simulationSpeed) ?? defaultPreferences.simulationSpeed
    for (const key of Object.keys(defaultPreferences) as (keyof Preferences)[]) {
      const value = values[key]
      if (key !== 'selectedId' && key !== 'dataSource' && key !== 'favoriteIds' && key !== 'recentIds' &&
          key !== 'groundStationId' && key !== 'simulationSpeed' && typeof value === 'boolean') {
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
    localStorage.setItem(storageKey, JSON.stringify({ ...preferences, defaultsVersion }))
  } catch {
    // The settings still apply for the current session.
  }
}
