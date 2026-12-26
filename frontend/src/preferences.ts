const storageKey = 'sat-orbit.preferences'
const previousBasemapKey = 'sat-orbit.basemap-style'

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
  showCountryLabels: true,
  darkBasemap: false,
  showSatelliteImagery: false,
  use2D: false,
  showHalos: true,
  showPlanetOrbits: true,
  showDwarfPlanets: true,
  // Renamed from showCatalogueDots when the default became off, so the old saved "on" doesn't carry over.
  catalogueDotsOn: false,
}

type Preferences = typeof defaultPreferences

export function loadPreferences(): Preferences {
  const preferences = { ...defaultPreferences }
  try {
    preferences.darkBasemap = localStorage.getItem(previousBasemapKey) === 'dark'
    const raw = localStorage.getItem(storageKey)
    if (!raw) return preferences
    const saved: unknown = JSON.parse(raw)
    if (!saved || typeof saved !== 'object') return preferences
    const values = saved as Record<string, unknown>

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
    localStorage.setItem(storageKey, JSON.stringify(preferences))
  } catch {
    // The settings still apply for the current session.
  }
}
