import { useState } from 'react'
import type { loadPreferences } from '../preferences'

/** The globe display toggles shown in the settings dialog. */
export function useDisplaySettings(initial: ReturnType<typeof loadPreferences>) {
  const [showStars, setShowStars] = useState(initial.showStars)
  const [showStarNames, setShowStarNames] = useState(initial.showStarNames)
  const [showSun, setShowSun] = useState(initial.showSun)
  const [showMoon, setShowMoon] = useState(initial.showMoon)
  const [showCountryLabels, setShowCountryLabels] = useState(initial.showCountryLabels)
  const [showHalos, setShowHalos] = useState(initial.showHalos)
  const [showPlanetOrbits, setShowPlanetOrbits] = useState(initial.showPlanetOrbits)
  const [darkBasemap, setDarkBasemap] = useState(initial.darkBasemap)
  const [showSatelliteImagery, setShowSatelliteImagery] = useState(initial.showSatelliteImagery)
  const [showCatalogueDots, setShowCatalogueDots] = useState(initial.showCatalogueDots)
  return {
    showStars, setShowStars, showStarNames, setShowStarNames, showSun, setShowSun, showMoon, setShowMoon, showCountryLabels, setShowCountryLabels,
    showHalos, setShowHalos, showPlanetOrbits, setShowPlanetOrbits, darkBasemap, setDarkBasemap,
    showSatelliteImagery, setShowSatelliteImagery, showCatalogueDots, setShowCatalogueDots,
  }
}

export type DisplaySettings = ReturnType<typeof useDisplaySettings>
