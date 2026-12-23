import { useState } from 'react'
import type { loadPreferences } from '../preferences'

/** The globe display toggles shown in the settings dialog. */
export function useDisplaySettings(initial: ReturnType<typeof loadPreferences>) {
  const [showStars, setShowStars] = useState(initial.showStars)
  const [showStarNames, setShowStarNames] = useState(initial.showStarNames)
  const [showCountryLabels, setShowCountryLabels] = useState(initial.showCountryLabels)
  const [showHalos, setShowHalos] = useState(initial.showHalos)
  const [showPlanetOrbits, setShowPlanetOrbits] = useState(initial.showPlanetOrbits)
  const [showDwarfPlanets, setShowDwarfPlanets] = useState(initial.showDwarfPlanets)
  const [darkBasemap, setDarkBasemap] = useState(initial.darkBasemap)
  const [showSatelliteImagery, setShowSatelliteImagery] = useState(initial.showSatelliteImagery)
  const [showCatalogueDots, setShowCatalogueDots] = useState(initial.catalogueDotsOn)
  return {
    showStars, setShowStars, showStarNames, setShowStarNames, showCountryLabels, setShowCountryLabels,
    showHalos, setShowHalos, showPlanetOrbits, setShowPlanetOrbits, showDwarfPlanets, setShowDwarfPlanets, darkBasemap, setDarkBasemap,
    showSatelliteImagery, setShowSatelliteImagery, showCatalogueDots, setShowCatalogueDots,
    // The Sun and Moon always show, like the planets; there is no setting for them.
    showSun: true, showMoon: true,
  }
}

export type DisplaySettings = ReturnType<typeof useDisplaySettings>
