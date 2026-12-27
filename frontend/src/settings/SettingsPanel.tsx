import { useId, type ReactNode } from 'react'
import { StatusMessage } from '../SpacecraftInfo'
import type { DisplaySettings } from './useDisplaySettings'
import type { DataSource } from '../preferences'
import { themes, useTheme } from '../theme/theme'
import { ResetSession } from './ResetSession'
import { chooseWithArrows } from '../a11y/arrowChoice'
import './settings.css'

type MapLayerStatus = { imageryError: string; imageryReady: boolean; tilesLoading: boolean; countryLabelsError: string; countryLabelsReady: boolean }

type Basemap = 'light' | 'dark' | 'satellite'
type StarMode = 'off' | 'stars' | 'names'

/** An on/off setting shown as a switch. */
function SwitchRow({ label, hint, checked, onChange, children }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void; children?: ReactNode }) {
  return <div className="settings-row">
    <label className="settings-row-main">
      <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" className="settings-switch" checked={checked} onChange={(event) => onChange(event.target.checked)}/>
    </label>
    {children}
  </div>
}

/** A setting whose options exclude each other, shown as a row of buttons. */
function ChoiceRow<T extends string>({ label, hint, value, options, onChange, children }: {
  label: string; hint?: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; children?: ReactNode
}) {
  const id = useId()
  return <div className="settings-row">
    <span className="settings-row-text"><strong id={id}>{label}</strong>{hint && <small>{hint}</small>}</span>
    <div className="settings-choice" role="radiogroup" aria-labelledby={id} onKeyDown={chooseWithArrows}>
      {options.map((option) => <button key={option.value} type="button" role="radio" aria-checked={value === option.value}
        tabIndex={value === option.value ? 0 : -1}
        onClick={() => onChange(option.value)}>{option.label}</button>)}
    </div>
    {children}
  </div>
}

/** The Settings tab of the right-hand panel, grouped into Look, Time, Map, Sky, Catalogue, Deep space and Data. */
export function SettingsPanel({ settings, status, dataSource, onDataSource, timeSimulation, onTimeSimulation }: {
  settings: DisplaySettings
  status: MapLayerStatus
  dataSource: DataSource
  onDataSource: (source: DataSource) => void
  timeSimulation: boolean
  onTimeSimulation: (value: boolean) => void
}) {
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

  return <>
    <h1 className="sr-only">Settings</h1>
    <section className="settings-group" aria-labelledby="settings-look">
      <h2 id="settings-look">Look</h2>
      <ChoiceRow label="Colour theme" value={theme} onChange={setTheme}
        options={themes.map(({ value, label }) => ({ value, label }))}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-time">
      <h2 id="settings-time">Time</h2>
      <SwitchRow label="Time simulation" hint="Adds a time bar to pause, speed up or jump to another time." checked={timeSimulation} onChange={onTimeSimulation}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-map">
      <h2 id="settings-map">Map</h2>
      <ChoiceRow label="Basemap" value={basemap} onChange={setBasemap}
        options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'satellite', label: 'Satellite' }]}>
        <StatusMessage message={showSatelliteImagery ? imageryError || (!imageryReady || tilesLoading ? 'Loading satellite imagery…' : '') : undefined} error={showSatelliteImagery && Boolean(imageryError)}/>
      </ChoiceRow>
      <SwitchRow label="Country labels" checked={showCountryLabels} onChange={setShowCountryLabels}>
        <StatusMessage message={showCountryLabels ? countryLabelsError || (!countryLabelsReady ? 'Loading country labels…' : '') : undefined} error={showCountryLabels && Boolean(countryLabelsError)}/>
      </SwitchRow>
    </section>
    <section className="settings-group" aria-labelledby="settings-sky">
      <h2 id="settings-sky">Sky</h2>
      <ChoiceRow label="Stars" hint="Blue names are the brightest stars, amber the nearest. 3D only." value={starMode} onChange={setStarMode}
        options={[{ value: 'off', label: 'Off' }, { value: 'stars', label: 'Stars' }, { value: 'names', label: 'With names' }]}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-catalogue">
      <h2 id="settings-catalogue">Catalogue</h2>
      <SwitchRow label="Catalogue as dots" hint="Follows the catalogue filter. Hidden around Earth above 300×." checked={showCatalogueDots} onChange={setShowCatalogueDots}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-deep">
      <h2 id="settings-deep">Deep space</h2>
      <SwitchRow label="Planet orbits" checked={showPlanetOrbits} onChange={setShowPlanetOrbits}/>
      <SwitchRow label="Dwarf planets" hint="Always available in Fly to." checked={showDwarfPlanets} onChange={setShowDwarfPlanets}/>
      <SwitchRow label="Halo orbits" hint="Idealised loops around L1 and L2." checked={showHalos} onChange={setShowHalos}/>
    </section>
    <section className="settings-group" aria-labelledby="settings-data">
      <h2 id="settings-data">Data</h2>
      <ChoiceRow label="Orbit data for Earth satellites" hint="Auto uses CelesTrak, or a built-in sample when that is down."
        value={dataSource} onChange={onDataSource}
        options={[{ value: 'auto', label: 'Auto' }, { value: 'celestrak', label: 'CelesTrak' }, { value: 'sample', label: 'Sample' }]}/>
    </section>
    <ResetSession/>
  </>
}
