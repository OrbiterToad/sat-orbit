import { forwardRef } from 'react'
import { X } from 'lucide-react'
import { StatusMessage } from '../SpacecraftInfo'
import type { DisplaySettings } from './useDisplaySettings'

type MapLayerStatus = { imageryError: string; imageryReady: boolean; tilesLoading: boolean; countryLabelsError: string; countryLabelsReady: boolean }

/** The settings modal with the Cesium display controls. */
export const SettingsDialog = forwardRef<HTMLDialogElement, { settings: DisplaySettings; status: MapLayerStatus }>(function SettingsDialog({ settings, status }, ref) {
  const {
    darkBasemap, setDarkBasemap, showSatelliteImagery, setShowSatelliteImagery, showCountryLabels, setShowCountryLabels,
    showStars, setShowStars, showStarNames, setShowStarNames, showSun, setShowSun, showMoon, setShowMoon, showPlanetOrbits, setShowPlanetOrbits, showHalos, setShowHalos,
    showCatalogueDots, setShowCatalogueDots,
  } = settings
  const { imageryError, imageryReady, tilesLoading, countryLabelsError, countryLabelsReady } = status
  return <dialog ref={ref} className="settings-modal" aria-labelledby="settings-title" onClick={(event) => {
    if (event.target !== event.currentTarget) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
      event.currentTarget.close()
    }
  }}><header><h2 id="settings-title">Settings</h2><button className="icon-button" aria-label="Close settings" onClick={(event) => event.currentTarget.closest('dialog')?.close()}><X size={17}/></button></header><div className="settings-options">
    <label><span><strong>Catalogue as dots</strong><small>Show everything in the catalogue's current filter as faint dots, around Earth and in the L1/L2 and deep-space views. Click or tap one to select it. Earth dots hide above 300× speed.</small></span><input type="checkbox" checked={showCatalogueDots} onChange={(event)=>setShowCatalogueDots(event.target.checked)}/></label>
    <label><span><strong>Dark basemap</strong><small>Use a dark map when satellite imagery is off.</small></span><input type="checkbox" checked={darkBasemap} onChange={(event)=>setDarkBasemap(event.target.checked)}/></label>
    <label><span><strong>Satellite imagery</strong><small>Use the ArcGIS World Imagery basemap.</small></span><input type="checkbox" checked={showSatelliteImagery} onChange={(event)=>setShowSatelliteImagery(event.target.checked)}/></label>
    <label><span><strong>Country labels</strong><small>Show country names and borders on the map.</small></span><input type="checkbox" checked={showCountryLabels} onChange={(event)=>setShowCountryLabels(event.target.checked)}/></label>
    <label><span><strong>Star background</strong><small>Available in 3D; fades out in 2D.</small></span><input type="checkbox" checked={showStars} onChange={(event)=>setShowStars(event.target.checked)}/></label>
    <label><span><strong>Star names</strong><small>Circle and name the brightest stars (blue) and the nearest stars (amber), with their distance. Click a circled star for its details.</small></span><input type="checkbox" checked={showStarNames} disabled={!showStars} onChange={(event)=>setShowStarNames(event.target.checked)}/></label>
    <label><span><strong>Sun</strong><small>Show the Sun in the 3D view.</small></span><input type="checkbox" checked={showSun} onChange={(event)=>setShowSun(event.target.checked)}/></label>
    <label><span><strong>Moon</strong><small>Show the Moon in the 3D view.</small></span><input type="checkbox" checked={showMoon} onChange={(event)=>setShowMoon(event.target.checked)}/></label>
    <label><span><strong>Planet orbits</strong><small>Fade in planetary orbits when zooming far away from Earth.</small></span><input type="checkbox" checked={showPlanetOrbits} onChange={(event)=>setShowPlanetOrbits(event.target.checked)}/></label>
    <label><span><strong>Simulated halo orbits</strong><small>Show idealized three-body halo loops around L1 and L2.</small></span><input type="checkbox" checked={showHalos} onChange={(event)=>setShowHalos(event.target.checked)}/></label>
  </div>
    <StatusMessage message={showSatelliteImagery ? imageryError || (!imageryReady || tilesLoading ? 'Loading satellite imagery…' : '') : undefined} error={showSatelliteImagery && Boolean(imageryError)}/>
    <StatusMessage message={showCountryLabels ? countryLabelsError || (!countryLabelsReady ? 'Loading country labels…' : '') : undefined} error={showCountryLabels && Boolean(countryLabelsError)}/>
  </dialog>
})
