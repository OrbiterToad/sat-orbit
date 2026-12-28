import { Fragment } from 'react'
import { Layers3 } from 'lucide-react'
import type { CatalogueFreshness } from '../api'
import { StatusMessage } from '../SpacecraftInfo'
import { LocalTime } from '../LocalTime'
import type { Catalogue } from '../data/useCatalogue'
import type { SelectedSatellite } from './DetailsPanel'
import type { FarSelection } from '../far/useFarView'
import type { FarTarget } from '../lagrange'
import { FarSourceCard } from './FarSource'
import { FarAboutCards, farAboutIntro } from './FarAbout'
import { UsageCard } from '../usage/UsageCard'
import { DataHealthCard } from '../dataHealth/DataHealthCard'
import { NumbersCard } from './NumbersCard'
import { GUIDE_LINKS } from '../guide/links'
import { InstallCard } from '../install/InstallCard'

const catalogueStatusLabels: Record<CatalogueFreshness['status'], string> = {
  sample: 'Sample mode · Fixed SatNOGS elements',
  sample_fallback: 'CelesTrak unavailable · Showing fixed SatNOGS samples',
  snapshot: 'Cached CelesTrak snapshot',
  cached: 'Cached CelesTrak catalogue',
  mixed: 'CelesTrak catalogue includes cached groups',
  synced: 'CelesTrak catalogue refreshed',
}

/** The About tab: orbital element freshness and how the app works. The data source choice lives in Settings. */
export function AboutTab({ selection, farTarget, far, catalogue }: {
  selection: SelectedSatellite
  /** A far spacecraft or view; its Horizons source replaces the satellite's orbital elements. */
  farTarget: FarTarget | null
  far: FarSelection
  catalogue: Catalogue
}) {
  const { dataSource, selectedSatellite, selectedPosition } = selection
  const { satellites, catalogueFreshness, catalogLoading, catalogError } = catalogue
  const orbitalElements = selectedPosition ?? selectedSatellite
  const catalogueStatus = dataSource === 'sample' ? catalogueStatusLabels.sample :
    catalogLoading ? 'Loading CelesTrak catalogue…' :
      catalogError && satellites.length === 0 ? 'CelesTrak catalogue unavailable' :
        catalogueFreshness ? catalogueStatusLabels[catalogueFreshness.status] : 'CelesTrak sync time unavailable'
  const lastCatalogueSync = dataSource !== 'sample' ? catalogueFreshness?.last_synced_at : null
  return <>
    <h1 className="sr-only">About</h1><p className="tab-description">{farTarget
      ? farAboutIntro(far)
      : 'Satellite locations shown here are orbital predictions, not live GPS telemetry.'}</p>
    {farTarget ? <FarSourceCard farTarget={farTarget} far={far}/> : <section className="tle-card">
      <div className="tle-heading">
        <span><Layers3 size={14}/> Orbital elements</span>
        {orbitalElements && <span className={`tle-age ${orbitalElements.tle_stale ? 'stale' : ''}`}>
          {orbitalElements.tle_stale ? 'Stale · ' : ''}Age {orbitalElements.tle_age_hours.toFixed(1)} h
        </span>}
      </div>
      <p className="tle-epoch">Name in the TLE <b>{orbitalElements?.name ?? '—'}</b></p>
      <p className="tle-epoch">TLE epoch <b>{orbitalElements ? <LocalTime value={orbitalElements.tle_epoch}/> : '—'}</b></p>
      {lastCatalogueSync && <p className="tle-epoch">
        Latest CelesTrak group sync <b><LocalTime value={lastCatalogueSync}/></b>
      </p>}
      <StatusMessage message={catalogueStatus}/>
      {catalogError && satellites.length > 0 && <p>Catalogue refresh failed. Showing the last loaded catalogue.</p>}
      {catalogError && dataSource === 'sample' && <p role="status">Sample catalogue unavailable.</p>}
      {catalogueFreshness?.partial && dataSource !== 'sample' && <p>Some configured CelesTrak groups are unavailable.</p>}
      {orbitalElements?.tle_stale && <p className="tle-warning">These orbital elements are stale. Predictions may be less accurate.</p>}
    </section>}
    {farTarget ? <FarAboutCards far={far}/> : <>
    <section className="about-card"><h2>How calculations work</h2><p>The backend retrieves Two-Line Element (TLE) sets and propagates them to the selected time with SGP4. The resulting TEME position is transformed to an Earth-fixed frame for display on the globe.</p></section>
    <section className="about-card"><h2>Marker scale and prediction limits</h2><p>The marker is sized for visibility on your screen. Its size and glow don’t represent the spacecraft’s dimensions or the uncertainty of its position. The ground track shows where the predicted path passes over Earth.</p><p>A TLE describes an orbit at a reference time called its epoch. Predictions tend to become less reliable farther from that time, and a manoeuvre after the epoch can shift the actual path. The app shows the TLE’s age and flags old elements. See <a href="https://ssd.jpl.nasa.gov/horizons/manual.html" target="_blank" rel="noreferrer">NASA JPL’s prediction guidance</a>.</p></section>
    <section className="about-card"><h2>Data sources</h2><p>CelesTrak supplies live TLEs. Mission summaries come from Wikipedia. Spacecraft facts come from <a href="https://discosweb.esoc.esa.int/" target="_blank" rel="noreferrer">ESA DISCOSweb</a>; sat-orbit acknowledges ESA’s work maintaining this catalogue. NASA’s <a href="https://images.nasa.gov/" target="_blank" rel="noreferrer">Image and Video Library</a> and <a href="https://commons.wikimedia.org/" target="_blank" rel="noreferrer">Wikimedia Commons</a> provide spacecraft and mission photos. NASA GIBS provides Earth-observation products for supported platforms. Image results load only when requested; TLE positions remain SGP4 predictions.</p></section>
    </>}
    <NumbersCard/>
    <section className="about-card"><h2>Guides</h2><p>{GUIDE_LINKS.map(([slug, label], index) => <Fragment key={slug}>{index > 0 && ' · '}<a href={`${import.meta.env.BASE_URL}${slug}/`} target="_blank" rel="noreferrer">{label}</a></Fragment>)}</p></section>
    <section className="about-card"><h2>Map data</h2><p>The globe is drawn with <a href="https://cesium.com/platform/cesiumjs/" target="_blank" rel="noreferrer">CesiumJS</a>. Basemap © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, © <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>; offline fallback imagery from <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>. Planet textures © <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">Solar System Scope</a>, based on NASA mission data, used under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> (resized and converted to WebP). Textures for the moons of Jupiter and Saturn come from <a href="https://github.com/nasa/NASA-3D-Resources" target="_blank" rel="noreferrer">NASA 3D Resources</a> (Voyager, Galileo and Cassini maps; areas never photographed are blank). Phobos uses a Viking map by Phil Stooke (via USGS) on a Mars Express shape model (ESA/DLR/FU Berlin), and Deimos his later map (NASA PDS) on a <a href="https://doi.org/10.1186/s40623-023-01814-7" target="_blank" rel="noreferrer">shape model by Ernst et al. 2023</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, simplified). Pluto and Charon use <a href="https://science.nasa.gov/mission/new-horizons/" target="_blank" rel="noreferrer">New Horizons</a> maps (NASA/JHUAPL/SwRI, USGS) and Ceres a <a href="https://science.nasa.gov/mission/dawn/" target="_blank" rel="noreferrer">Dawn</a> map (NASA/JPL/DLR, USGS), with areas never photographed filled in a plain tone. Eris and Makemake have never been mapped. Planet rotation follows the IAU WGCCRE 2015 report. Satellite imagery and country labels: Esri, Maxar, Earthstar Geographics, and the GIS User Community, via <a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9" target="_blank" rel="noreferrer">Esri World Imagery</a>.</p></section>
    <InstallCard/>
    <UsageCard/>
    <DataHealthCard/>
    <section className="about-card"><h2>Inspiration</h2><p>Inspired by <a href="https://github.com/EnguerranVidal/PySatTracker" target="_blank" rel="noreferrer">PySatTracker</a>. sat-orbit is an independent project.</p></section>
  </>
}
