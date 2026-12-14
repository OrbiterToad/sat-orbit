import { memo, useRef, useState } from 'react'
import { Search, Star, X } from 'lucide-react'
import {
  featuredSatellites, missionCollections, orbitTagInfo, rankSatellites, satelliteDisplayName,
  type MissionCollection, type OrbitTag, type Satellite,
} from './satelliteSearch'
import { SearchMatch } from './SearchMatch'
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
}

export const SatelliteCatalogue = memo(function SatelliteCatalogue({
  satellites, loading, error, notice, selectedId, favoriteIds, hideNonPayloads, onHideNonPayloads, onSelect, onFavorite,
}: CatalogueProps) {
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

  return <>
    <h2 className="panel-heading">Satellites <span className="count">{satellites.length.toString().padStart(2, '0')}</span></h2>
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
