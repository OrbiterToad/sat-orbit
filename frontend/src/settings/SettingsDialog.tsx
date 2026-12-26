import { forwardRef, useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { StatusMessage } from '../SpacecraftInfo'
import type { DisplaySettings } from './useDisplaySettings'
import type { DataSource } from '../preferences'
import { themes, useTheme } from '../theme/theme'
import './settings.css'

type MapLayerStatus = { imageryError: string; imageryReady: boolean; tilesLoading: boolean; countryLabelsError: string; countryLabelsReady: boolean }

type Basemap = 'light' | 'dark' | 'satellite'
type StarMode = 'off' | 'stars' | 'names'

/** An on/off setting shown as a switch. */
function SwitchRow({ label, hint, checked, onChange, children }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void; children?: ReactNode }) {
  return <div className="settings-row">
    <label className="settings-row-main">
      <span><strong>{label}</strong><small>{hint}</small></span>
      <input type="checkbox" role="switch" className="settings-switch" checked={checked} onChange={(event) => onChange(event.target.checked)}/>
    </label>
    {children}
  </div>
}

/** A setting whose options exclude each other, shown as a row of buttons. */
function ChoiceRow<T extends string>({ label, hint, value, options, onChange, children }: {
  label: string; hint: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; children?: ReactNode
}) {
  const id = useId()
  return <div className="settings-row">
    <span className="settings-row-text"><strong id={id}>{label}</strong><small>{hint}</small></span>
    <div className="settings-choice" role="radiogroup" aria-labelledby={id}>
      {options.map((option) => <button key={option.value} type="button" role="radio" aria-checked={value === option.value}
        onClick={() => onChange(option.value)}>{option.label}</button>)}
    </div>
    {children}
  </div>
}

/** The settings modal, grouped into Look, Time, Map, Sky, Catalogue, Deep space and Data. */
export const SettingsDialog = forwardRef<HTMLDialogElement, {
  settings: DisplaySettings
  status: MapLayerStatus
  dataSource: DataSource
  onDataSource: (source: DataSource) => void
  timeSimulation: boolean
  onTimeSimulation: (value: boolean) => void
}>(function SettingsDialog({ settings, status, dataSource, onDataSource, timeSimulation, onTimeSimulation }, ref) {
  const {
    darkBasemap, setDarkBasemap, showSatelliteImagery, setShowSatelliteImagery, showCountryLabels, setShowCountryLabels,
    showStars, setShowStars, showStarNames, setShowStarNames, showPlanetOrbits, setShowPlanetOrbits, showHalos, setShowHalos,
    showDwarfPlanets, setShowDwarfPlanets, showCatalogueDots, setShowCatalogueDots,
  } = settings
  const [theme, setTheme] = useTheme()
  const { imageryError, imageryReady, tilesLoading, countryLabelsError, countryLabelsReady } = status

  const basemap: Basemap = showSatelliteImagery ? 'satellite' : darkBasemap ? 'dark' : 'light'
  const setBasemap = (next: Basemap) => {
    setShowSatelliteImagery(next === 'satellite')
    if (next !== 'satellite') setDarkBasemap(next === 'dark')
  }
  const starMode: StarMode = !showStars ? 'off' : showStarNames ? 'names' : 'stars'
  const setStarMode = (next: StarMode) => {
    setShowStars(next !== 'off')
    setShowStarNames(next === 'names')
  }

  return <dialog ref={ref} className="settings-modal" aria-labelledby="settings-title" onClick={(event) => {
    if (event.target !== event.currentTarget) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
      event.currentTarget.close()
    }
  }}><header><h2 id="settings-title">Settings</h2><button className="icon-button" aria-label="Close settings" onClick={(event) => event.currentTarget.closest('dialog')?.close()}><X size={17}/></button></header>
    <section className="settings-group" aria-labelledby="settings-look">
      <h3 id="settings-look">Look</h3>
      <ChoiceRow label="Colour theme" hint="Highlight and background colours for the whole site." value={theme} onChange={setTheme}
        options={themes.map(({ value, label }) => ({ value, label }))}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-time">
      <h3 id="settings-time">Time</h3>
      <SwitchRow label="Time simulation" hint="Adds a time bar to pause, speed up or jump to another time." checked={timeSimulation} onChange={onTimeSimulation}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-map">
      <h3 id="settings-map">Map</h3>
      <ChoiceRow label="Basemap" hint="The map under the globe." value={basemap} onChange={setBasemap}
        options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'satellite', label: 'Satellite' }]}>
        <StatusMessage message={showSatelliteImagery ? imageryError || (!imageryReady || tilesLoading ? 'Loading satellite imagery…' : '') : undefined} error={showSatelliteImagery && Boolean(imageryError)}/>
      </ChoiceRow>
      <SwitchRow label="Country labels" hint="Country names and borders, on any basemap." checked={showCountryLabels} onChange={setShowCountryLabels}>
        <StatusMessage message={showCountryLabels ? countryLabelsError || (!countryLabelsReady ? 'Loading country labels…' : '') : undefined} error={showCountryLabels && Boolean(countryLabelsError)}/>
      </SwitchRow>
    </section>
    <section className="settings-group" aria-labelledby="settings-sky">
      <h3 id="settings-sky">Sky</h3>
      <ChoiceRow label="Stars" hint="Names circle the brightest stars (blue) and the nearest (amber). Click one to see it in Selected object. 3D only." value={starMode} onChange={setStarMode}
        options={[{ value: 'off', label: 'Off' }, { value: 'stars', label: 'Stars' }, { value: 'names', label: 'With names' }]}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-catalogue">
      <h3 id="settings-catalogue">Catalogue</h3>
      <SwitchRow label="Catalogue as dots" hint="Show everything in the current filter as faint dots, around Earth and in the far views. Earth dots hide above 300×." checked={showCatalogueDots} onChange={setShowCatalogueDots}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-deep">
      <h3 id="settings-deep">Deep space</h3>
      <SwitchRow label="Planet orbits" hint="Fade in planet orbits when zoomed far from Earth." checked={showPlanetOrbits} onChange={setShowPlanetOrbits}/>
      <SwitchRow label="Show dwarf planets" hint="Ceres, Pluto, Makemake and Eris in the Sun-centred view. When off, you can still visit them from Fly to." checked={showDwarfPlanets} onChange={setShowDwarfPlanets}/>
      <SwitchRow label="Halo orbits" hint="Idealised three-body loops around L1 and L2." checked={showHalos} onChange={setShowHalos}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-data">
      <h3 id="settings-data">Data</h3>
      <ChoiceRow label="Orbit data for Earth satellites" hint="Auto uses live CelesTrak data and falls back to a built-in sample when it is unavailable."
        value={dataSource} onChange={onDataSource}
        options={[{ value: 'auto', label: 'Auto' }, { value: 'celestrak', label: 'CelesTrak' }, { value: 'sample', label: 'Sample' }]}/>
    </section>
  </dialog>
})
