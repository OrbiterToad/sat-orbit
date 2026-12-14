import { memo, useRef, useState } from 'react'
import { Search, Star, X } from 'lucide-react'
import {
  featuredSatellites, missionCollections, orbitTagInfo, rankSatellites, satelliteDisplayName,
  type MissionCollection, type OrbitTag, type Satellite,
} from './satelliteSearch'
import { SearchMatch } from './SearchMatch'
import { formatDistance, type FarTarget, type LagrangeList } from './lagrange'
import { deepGroupLabel, formatAu, type DeepList } from './deepSpace'
const orbitClasses = ['LEO', 'MEO', 'GEO', 'HEO']
const orbitTags: OrbitTag[] = ['SSO', 'PO']
const missionIds = Object.keys(missionCollections) as MissionCollection[]
const isPayload = (satellite: Satellite) => !satellite.object_kind || satellite.object_kind === 'payload'
const catalogueViews = ['All', 'Featured', 'Favorites'] as const

type CatalogueProps = {
  satellites: Satellite[]
  loading: boolean
  error: string
  notice: string
  selectedId: number
  favoriteIds: number[]
  hideNonPayloads: boolean
  onHideNonPayloads: (hide: boolean) => void
  onSelect: (id: number) => void
  onFavorite: (id: number) => void
  lagrange: LagrangeList | null
  lagrangeError: string
  farTarget: FarTarget | null
  deep: DeepList | null
  deepError: string
  onSelectFar: (target: FarTarget) => void
}

export const SatelliteCatalogue = memo(function SatelliteCatalogue({
  satellites, loading, error, notice, selectedId, favoriteIds, hideNonPayloads, onHideNonPayloads, onSelect, onFavorite,
  lagrange, lagrangeError, farTarget, deep, deepError, onSelectFar,
}: CatalogueProps) {
  const [mode, setMode] = useState<'earth' | 'lagrange' | 'deep'>(
    farTarget?.kind === 'deep' || farTarget?.kind === 'preset' ? 'deep' : farTarget ? 'lagrange' : 'earth')

  const [view, setView] = useState<(typeof catalogueViews)[number]>('All')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('ALL')
  const [orbitTag, setOrbitTag] = useState<OrbitTag | 'ALL'>('ALL')
  const [mission, setMission] = useState<MissionCollection | 'ALL'>('ALL')
  const searchInput = useRef<HTMLInputElement>(null)
  const availableClasses = orbitClasses.filter((item) => satellites.some((satellite) => satellite.category === item))
  const activeCategory = availableClasses.includes(category) ? category : 'ALL'
  const availableTags = orbitTags.filter((tag) => satellites.some((satellite) => satellite.orbit_tags?.includes(tag)))
  const activeTag = orbitTag !== 'ALL' && availableTags.includes(orbitTag) ? orbitTag : 'ALL'
  const availableMissions = missionIds.filter((id) => satellites.some((satellite) => satellite.mission_collections?.includes(id)))
  const activeMission = mission !== 'ALL' && availableMissions.includes(mission) ? mission : 'ALL'
  const nonPayloadCount = satellites.filter((satellite) => !isPayload(satellite)).length
  const hidingNonPayloads = hideNonPayloads && nonPayloadCount > 0
  const favorites = new Set(favoriteIds)
  const scopedSatellites = view === 'Featured'
    ? [...featuredSatellites.keys()].flatMap((id) => satellites.filter((satellite) => satellite.id === id))
    : view === 'Favorites' ? satellites.filter((satellite) => favorites.has(satellite.id)) : satellites
  const visibleSatellites = rankSatellites(
    scopedSatellites.filter((satellite) =>
      (activeCategory === 'ALL' || satellite.category === activeCategory) &&
      (activeTag === 'ALL' || Boolean(satellite.orbit_tags?.includes(activeTag))) &&
      (activeMission === 'ALL' || Boolean(satellite.mission_collections?.includes(activeMission))) &&
      (!hidingNonPayloads || isPayload(satellite))),
    query,
  )
  const hasFilters = view !== 'All' || activeCategory !== 'ALL' || activeTag !== 'ALL' || activeMission !== 'ALL' || hidingNonPayloads
  const message = loading ? 'Loading satellites…' : error ||
    (satellites.length === 0 ? 'No satellites are available from this source.' :
      view === 'Favorites' && favorites.size === 0 ? 'Star a satellite to add it to your favorites.' :
        scopedSatellites.length === 0 ? `No ${view === 'Favorites' ? 'favorites' : 'featured satellites'} are available from this source.` :
          visibleSatellites.length === 0 ? 'No satellites match these filters.' : '')

  function clearFilters() {
    setView('All')
    setCategory('ALL')
    setOrbitTag('ALL')
    setMission('ALL')
    onHideNonPayloads(false)
    searchInput.current?.focus()
  }

  function filterChip(label: string, onRemove: () => void) {
    return <button key={label} className="filter-chip" aria-label={`Remove ${label} filter`} onClick={() => {
      onRemove()
      searchInput.current?.focus()
    }}>{label}<X size={12} aria-hidden="true"/></button>
  }

  const modeSwitch = <div className="catalogue-mode" role="group" aria-label="Catalogue">
    <button className="filter" aria-pressed={mode === 'earth'} onClick={() => setMode('earth')}>Earth orbit</button>
    <button className="filter" aria-pressed={mode === 'lagrange'} onClick={() => setMode('lagrange')}>L1 / L2</button>
    <button className="filter" aria-pressed={mode === 'deep'} onClick={() => setMode('deep')}>Deep space</button>
  </div>

  if (mode === 'deep') {
    const spacecraft = deep?.spacecraft ?? []
    const classes = [...new Set(spacecraft.map((item) => item.classification))]
      .sort((a, b) => a === 'deep-space' ? -1 : b === 'deep-space' ? 1 : a.localeCompare(b))
    const status = deepError || (!deep ? 'Loading deep-space spacecraft…' : deep.status === 'discovering'
      ? `Discovering spacecraft in JPL Horizons…${deep.progress?.total ? ` ${deep.progress.checked} of ${deep.progress.total} checked.` : ''}`
      : spacecraft.length === 0 ? 'No deep-space spacecraft are listed yet.' : '')
    return <>
      <h2 className="panel-heading">Spacecraft <span className="count">{spacecraft.length.toString().padStart(2, '0')}</span></h2>
      {modeSwitch}
      <p className="lagrange-intro">Spacecraft beyond Earth and the Moon, from Voyager to Mars orbiters. Selecting one flies the camera out to it in a Sun-centred view.</p>
      <div className="lagrange-presets" role="group" aria-label="Frame the solar system">
        {(['inner', 'outer', 'heliosphere'] as const).map((preset) => <button key={preset} className="filter"
          aria-pressed={farTarget?.kind === 'preset' && farTarget.preset === preset}
          onClick={() => onSelectFar({ kind: 'preset', preset })}>{preset === 'inner' ? 'Inner planets' : preset === 'outer' ? 'Outer planets' : 'Heliosphere'}</button>)}
      </div>
      <div className="satellite-list">
        <p className={`status-message empty-list ${deepError ? 'status-message-error' : ''}`} role="status">{status}</p>
        {classes.map((classification) => <section key={classification} aria-label={deepGroupLabel(classification)}>
          <div className="section-label lagrange-group">{deepGroupLabel(classification)} <span>{spacecraft.filter((item) => item.classification === classification).length}</span></div>
          {spacecraft.filter((item) => item.classification === classification).map((item) => {
            const selected = farTarget?.kind === 'deep' && farTarget.id === item.id
            return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={item.id}>
              <button className="sat-card" aria-pressed={selected} onClick={() => onSelectFar({ kind: 'deep', id: item.id })}>
                <strong className="satellite-name" title={item.name}>{item.name}</strong>
                <small className="satellite-row-details">
                  <span className="satellite-id">Horizons {item.id}</span>
                  {item.distance_from_earth_km != null && <span>{formatAu(item.distance_from_earth_km)} from Earth</span>}
                </small>
              </button>
            </div>
          })}
        </section>)}
        {deep?.discovered_at && <p className="lagrange-footnote">Discovered from JPL Horizons on {deep.discovered_at.slice(0, 10)}. No spacecraft list is built in.</p>}
      </div>
    </>
  }

  if (mode === 'lagrange') {
    const groups = (['L1', 'L2'] as const).map((point) => ({
      point, spacecraft: (lagrange?.spacecraft ?? []).filter((item) => item.classification === point),
    }))
    const status = lagrangeError || (!lagrange ? 'Loading L1/L2 spacecraft…' : lagrange.status === 'discovering'
      ? `Discovering spacecraft in JPL Horizons…${lagrange.progress?.total ? ` ${lagrange.progress.checked} of ${lagrange.progress.total} checked.` : ''}`
      : lagrange.spacecraft.length === 0 ? 'No spacecraft are currently near L1 or L2.' : '')
    return <>
      <h2 className="panel-heading">Spacecraft <span className="count">{(lagrange?.spacecraft.length ?? 0).toString().padStart(2, '0')}</span></h2>
      {modeSwitch}
      <p className="lagrange-intro">Spacecraft orbiting the Sun–Earth Lagrange points, about 1.5 million km from Earth. Selecting one flies the camera out to it.</p>
      <div className="lagrange-presets" role="group" aria-label="Frame Lagrange points">
        {(['L1', 'L2', 'both'] as const).map((point) => <button key={point} className="filter"
          aria-pressed={farTarget?.kind === 'point' && farTarget.point === point}
          onClick={() => onSelectFar({ kind: 'point', point })}>{point === 'both' ? 'Frame both' : `Frame ${point}`}</button>)}
      </div>
      <div className="satellite-list">
        <p className={`status-message empty-list ${lagrangeError ? 'status-message-error' : ''}`} role="status">{status}</p>
        {groups.map(({ point, spacecraft }) => spacecraft.length > 0 && <section key={point} aria-label={`${point} spacecraft`}>
          <div className="section-label lagrange-group">Sun–Earth {point} <span>{spacecraft.length}</span></div>
          {spacecraft.map((item) => {
            const selected = farTarget?.kind === 'spacecraft' && farTarget.id === item.id
            return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={item.id}>
              <button className="sat-card" aria-pressed={selected} onClick={() => onSelectFar({ kind: 'spacecraft', id: item.id })}>
                <strong className="satellite-name" title={item.name}>{item.name}</strong>
                <small className="satellite-row-details">
                  <span className="satellite-id">Horizons {item.id}</span>
                  {item.reference_distance_km != null && <span>{formatDistance(item.reference_distance_km)} from {point}</span>}
                </small>
              </button>
            </div>
          })}
        </section>)}
        {lagrange?.discovered_at && <p className="lagrange-footnote">Discovered from JPL Horizons on {lagrange.discovered_at.slice(0, 10)}. No spacecraft list is built in.</p>}
      </div>
    </>
  }

  return <>
    <h2 className="panel-heading">Satellites <span className="count">{satellites.length.toString().padStart(2, '0')}</span></h2>
    {modeSwitch}
    <form className="search" role="search" onSubmit={(event) => {
      event.preventDefault()
      if (!loading && query.trim() && visibleSatellites[0]) onSelect(visibleSatellites[0].id)
    }}>
      <Search size={16} aria-hidden="true"/>
      <input ref={searchInput} type="search" aria-label="Search by satellite name or NORAD ID" value={query}
        onChange={(event) => setQuery(event.target.value)} placeholder="Search name or NORAD ID…"/>
      {query && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => {
        setQuery('')
        searchInput.current?.focus()
      }}><X size={15} aria-hidden="true"/></button>}
    </form>
    <div className="catalogue-views" role="group" aria-label="Catalogue view">
      {catalogueViews.map((item) => <button key={item} className="filter" aria-pressed={view === item}
        onClick={() => { setView(item); setCategory('ALL') }}>{item}</button>)}
    </div>
    {availableMissions.length > 0 && <label className="mission-select">
      <span>Mission</span>
      <select value={activeMission} onChange={(event) => setMission(event.target.value as MissionCollection | 'ALL')}>
        <option value="ALL">All missions</option>
        {availableMissions.map((id) => <option key={id} value={id}>{missionCollections[id]}</option>)}
      </select>
    </label>}
    <div className="catalogue-orbits">
      <div className="filter-row" role="group" aria-label="Orbit class">
        {['ALL', ...availableClasses].map((item) => <button key={item} className="filter"
          aria-pressed={activeCategory === item} onClick={() => setCategory(item)}>{item === 'ALL' ? 'Any orbit' : item}</button>)}
      </div>
      {availableTags.length > 0 && <div className="filter-row orbit-type-filters" role="group" aria-label="Orbit type">
        {availableTags.map((tag) => <button key={tag} className="filter" aria-pressed={activeTag === tag}
          title={orbitTagInfo[tag].label} aria-label={`${orbitTagInfo[tag].label} (${tag})`}
          onClick={() => setOrbitTag(activeTag === tag ? 'ALL' : tag)}>{tag}</button>)}
      </div>}
    </div>
    {nonPayloadCount > 0 && <label className="hide-non-payloads">
      <input type="checkbox" checked={hideNonPayloads} onChange={(event) => onHideNonPayloads(event.target.checked)}/>
      Hide rocket bodies & debris <span>{nonPayloadCount}</span>
    </label>}
    {hasFilters && <div className="active-filters" role="group" aria-label="Active search filters">
      {view !== 'All' && filterChip(view, () => setView('All'))}
      {activeMission !== 'ALL' && filterChip(missionCollections[activeMission], () => setMission('ALL'))}
      {activeCategory !== 'ALL' && filterChip(activeCategory, () => setCategory('ALL'))}
      {activeTag !== 'ALL' && filterChip(activeTag, () => setOrbitTag('ALL'))}
      {hidingNonPayloads && filterChip('No rocket bodies or debris', () => onHideNonPayloads(false))}
    </div>}
    <div className="section-label">Catalogue <span>{visibleSatellites.length} / {scopedSatellites.length}</span></div>
    {notice && <p className="status-message catalogue-notice" role="status">{notice}</p>}
    <div className="satellite-list">
      <p className={`status-message empty-list ${error ? 'status-message-error' : ''}`} role="status">{message}</p>
      {!loading && !error && hasFilters && satellites.length > 0 && visibleSatellites.length === 0 &&
        <button className="filter clear-filters" onClick={clearFilters}>{query.trim() ? 'Search all satellites' : 'Clear filters'}</button>}
      {!loading && visibleSatellites.map((satellite) => {
        const name = satelliteDisplayName(satellite)
        const selected = selectedId === satellite.id
        const favorite = favorites.has(satellite.id)
        return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={satellite.id}>
          <button className="sat-card" aria-pressed={selected} onClick={() => onSelect(satellite.id)}>
            <strong className="satellite-name" title={name}><SearchMatch text={name} query={query}/></strong>
            <small className="satellite-row-details">
              <span className="satellite-id"><SearchMatch text={`NORAD ${satellite.norad_id}`} query={query}/></span>
              <span>{satellite.category}</span>
              {satellite.orbit_tags?.map((tag) => <span key={tag} className="orbit-tag" title={orbitTagInfo[tag].label}>{tag}</span>)}
              {satellite.object_kind === 'rocket-body' && <span className="object-kind-label">Rocket body</span>}
              {satellite.object_kind === 'debris' && <span className="object-kind-label">Debris</span>}
              {satellite.is_demo && <span>Sample</span>}
              {satellite.tle_stale && <span className="stale-list-label">Stale TLE</span>}
            </small>
          </button>
          <button className="favorite-button" aria-label={`Favorite ${name}`} aria-pressed={favorite}
            title={favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => onFavorite(satellite.id)}>
            <Star size={16} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true"/>
          </button>
        </div>
      })}
    </div>
  </>
})
