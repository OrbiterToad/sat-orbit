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
const regions = { ALL: 'All regions', earth: 'Earth orbit', lagrange: 'Sun–Earth L1 / L2', deep: 'Deep space' } as const
type Region = keyof typeof regions
type FarRow = Satellite & { far: { target: FarTarget; region: 'lagrange' | 'deep'; label: string; detail: string } }
const isFar = (satellite: Satellite): satellite is FarRow => 'far' in satellite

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
  const [view, setView] = useState<(typeof catalogueViews)[number]>('All')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('ALL')
  const [orbitTag, setOrbitTag] = useState<OrbitTag | 'ALL'>('ALL')
  const [mission, setMission] = useState<MissionCollection | 'ALL'>('ALL')
  const [region, setRegion] = useState<Region>('ALL')
  // Far-away spacecraft share the list; they carry their Horizons ID (negative, so it never clashes with NORAD).
  const farRows: FarRow[] = [
    ...(lagrange?.spacecraft ?? []).map((item) => ({
      id: item.id, norad_id: item.id, name: item.name, category: item.classification, tle_epoch: '', tle_age_hours: 0, tle_stale: false,
      far: { target: { kind: 'spacecraft', id: item.id } as FarTarget, region: 'lagrange' as const, label: `Sun–Earth ${item.classification}`,
        detail: item.reference_distance_km != null ? `${formatDistance(item.reference_distance_km)} from ${item.classification}` : '' },
    })),
    ...(deep?.spacecraft ?? []).map((item) => ({
      id: item.id, norad_id: item.id, name: item.name, category: deepGroupLabel(item.classification), tle_epoch: '', tle_age_hours: 0, tle_stale: false,
      far: { target: { kind: 'deep', id: item.id } as FarTarget, region: 'deep' as const, label: deepGroupLabel(item.classification),
        detail: item.distance_from_earth_km != null ? `${formatAu(item.distance_from_earth_km)} from Earth` : '' },
    })),
  ]
  const earthOnly = region === 'lagrange' || region === 'deep'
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
  const regionSatellites: Satellite[] = region === 'earth' ? satellites : region === 'lagrange' || region === 'deep'
    ? farRows.filter((row) => row.far.region === region) : [...satellites, ...farRows]
  const scopedSatellites = view === 'Featured'
    ? [...featuredSatellites.keys()].flatMap((id) => satellites.filter((satellite) => satellite.id === id))
    : view === 'Favorites' ? regionSatellites.filter((satellite) => favorites.has(satellite.id)) : regionSatellites
  const visibleSatellites = rankSatellites(
    scopedSatellites.filter((satellite) =>
      (activeCategory === 'ALL' || satellite.category === activeCategory) &&
      (activeTag === 'ALL' || Boolean(satellite.orbit_tags?.includes(activeTag))) &&
      (activeMission === 'ALL' || Boolean(satellite.mission_collections?.includes(activeMission))) &&
      (!hidingNonPayloads || isPayload(satellite))),
    query,
  )
  const hasFilters = view !== 'All' || region !== 'ALL' || activeCategory !== 'ALL' || activeTag !== 'ALL' || activeMission !== 'ALL' || hidingNonPayloads
  const farList = region === 'lagrange' ? lagrange : region === 'deep' ? deep : null
  const farError = region === 'lagrange' ? lagrangeError : region === 'deep' ? deepError : ''
  const farStatus = !earthOnly ? '' : farError || (!farList ? 'Loading far-away spacecraft…' : farList.status === 'discovering'
    ? `Discovering spacecraft in JPL Horizons…${farList.progress?.total ? ` ${farList.progress.checked} of ${farList.progress.total} checked.` : ''}` : '')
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
    setRegion('ALL')
    onHideNonPayloads(false)
    searchInput.current?.focus()
  }

  function filterChip(label: string, onRemove: () => void) {
    return <button key={label} className="filter-chip" aria-label={`Remove ${label} filter`} onClick={() => {
      onRemove()
      searchInput.current?.focus()
    }}>{label}<X size={12} aria-hidden="true"/></button>
  }

  return <>
    <h2 className="panel-heading">Satellites <span className="count">{(satellites.length + farRows.length).toString().padStart(2, '0')}</span></h2>
    <form className="search" role="search" onSubmit={(event) => {
      event.preventDefault()
      const top = visibleSatellites[0]
      if (!loading && query.trim() && top) {
        if (isFar(top)) onSelectFar(top.far.target)
        else onSelect(top.id)
      }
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
    <label className="mission-select">
      <span>Region</span>
      <select value={region} onChange={(event) => setRegion(event.target.value as Region)}>
        {(Object.keys(regions) as Region[]).map((id) => <option key={id} value={id}>{regions[id]}</option>)}
      </select>
    </label>
    {!earthOnly && availableMissions.length > 0 && <label className="mission-select">
      <span>Mission</span>
      <select value={activeMission} onChange={(event) => setMission(event.target.value as MissionCollection | 'ALL')}>
        <option value="ALL">All missions</option>
        {availableMissions.map((id) => <option key={id} value={id}>{missionCollections[id]}</option>)}
      </select>
    </label>}
    {!earthOnly && <div className="catalogue-orbits">
      <div className="filter-row" role="group" aria-label="Orbit class">
        {['ALL', ...availableClasses].map((item) => <button key={item} className="filter"
          aria-pressed={activeCategory === item} onClick={() => setCategory(item)}>{item === 'ALL' ? 'Any orbit' : item}</button>)}
      </div>
      {availableTags.length > 0 && <div className="filter-row orbit-type-filters" role="group" aria-label="Orbit type">
        {availableTags.map((tag) => <button key={tag} className="filter" aria-pressed={activeTag === tag}
          title={orbitTagInfo[tag].label} aria-label={`${orbitTagInfo[tag].label} (${tag})`}
          onClick={() => setOrbitTag(activeTag === tag ? 'ALL' : tag)}>{tag}</button>)}
      </div>}
    </div>}
    {!earthOnly && nonPayloadCount > 0 && <label className="hide-non-payloads">
      <input type="checkbox" checked={hideNonPayloads} onChange={(event) => onHideNonPayloads(event.target.checked)}/>
      Hide rocket bodies & debris <span>{nonPayloadCount}</span>
    </label>}
    {hasFilters && <div className="active-filters" role="group" aria-label="Active search filters">
      {view !== 'All' && filterChip(view, () => setView('All'))}
      {region !== 'ALL' && filterChip(regions[region], () => setRegion('ALL'))}
      {activeMission !== 'ALL' && filterChip(missionCollections[activeMission], () => setMission('ALL'))}
      {activeCategory !== 'ALL' && filterChip(activeCategory, () => setCategory('ALL'))}
      {activeTag !== 'ALL' && filterChip(activeTag, () => setOrbitTag('ALL'))}
      {hidingNonPayloads && !earthOnly && filterChip('No rocket bodies or debris', () => onHideNonPayloads(false))}
    </div>}
    <div className="section-label">Catalogue <span>{visibleSatellites.length} / {scopedSatellites.length}</span></div>
    {notice && <p className="status-message catalogue-notice" role="status">{notice}</p>}
    <div className="satellite-list">
      <p className={`status-message empty-list ${error || farError ? 'status-message-error' : ''}`} role="status">{farStatus || message}</p>
      {!loading && !error && hasFilters && satellites.length > 0 && visibleSatellites.length === 0 &&
        <button className="filter clear-filters" onClick={clearFilters}>{query.trim() ? 'Search all satellites' : 'Clear filters'}</button>}
      {!loading && visibleSatellites.map((satellite) => {
        if (isFar(satellite)) {
          const target = satellite.far.target
          const selected = farTarget?.kind === target.kind && 'id' in farTarget && 'id' in target && farTarget.id === target.id
          return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={satellite.id}>
            <button className="sat-card" aria-pressed={selected} onClick={() => onSelectFar(target)}>
              <strong className="satellite-name" title={satellite.name}><SearchMatch text={satellite.name} query={query}/></strong>
              <small className="satellite-row-details">
                <span className="satellite-id">Horizons {satellite.id}</span>
                <span className="far-label">{satellite.far.label}</span>
                {satellite.far.detail && <span>{satellite.far.detail}</span>}
              </small>
            </button>
          </div>
        }
        const name = satelliteDisplayName(satellite)
        const selected = !farTarget && selectedId === satellite.id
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
