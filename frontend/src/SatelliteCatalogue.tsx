import { memo, useRef, useState } from 'react'
import { Satellite as SatelliteIcon, Search, Signal, Star, X } from 'lucide-react'
import { featuredSatellites, rankSatellites, satelliteDisplayName, type Satellite } from './satelliteSearch'
import { SearchMatch } from './SearchMatch'
const orbitClasses = ['LEO', 'MEO', 'GEO', 'HEO']
const catalogueViews = ['All', 'Featured', 'Favorites'] as const

type CatalogueProps = {
  satellites: Satellite[]
  loading: boolean
  error: string
  notice: string
  selectedId: number
  favoriteIds: number[]
  onSelect: (id: number) => void
  onFavorite: (id: number) => void
}

export const SatelliteCatalogue = memo(function SatelliteCatalogue({
  satellites, loading, error, notice, selectedId, favoriteIds, onSelect, onFavorite,
}: CatalogueProps) {
  const [view, setView] = useState<(typeof catalogueViews)[number]>('All')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('ALL')
  const searchInput = useRef<HTMLInputElement>(null)
  const availableClasses = orbitClasses.filter((item) => satellites.some((satellite) => satellite.category === item))
  const activeCategory = availableClasses.includes(category) ? category : 'ALL'
  const favorites = new Set(favoriteIds)
  const scopedSatellites = view === 'Featured'
    ? [...featuredSatellites.keys()].flatMap((id) => satellites.filter((satellite) => satellite.id === id))
    : view === 'Favorites' ? satellites.filter((satellite) => favorites.has(satellite.id)) : satellites
  const visibleSatellites = rankSatellites(
    scopedSatellites.filter((satellite) => activeCategory === 'ALL' || satellite.category === activeCategory),
    query,
  )
  const hasFilters = view !== 'All' || activeCategory !== 'ALL'
  const message = loading ? 'Loading satellites…' : error ||
    (satellites.length === 0 ? 'No satellites are available from this source.' :
      view === 'Favorites' && favorites.size === 0 ? 'Star a satellite to add it to your favorites.' :
        scopedSatellites.length === 0 ? `No ${view === 'Favorites' ? 'favorites' : 'featured satellites'} are available from this source.` :
          visibleSatellites.length === 0 ? 'No satellites match these filters.' : '')

  function clearFilters() {
    setView('All')
    setCategory('ALL')
    searchInput.current?.focus()
  }

  return <>
    <div className="panel-heading">
      <div><span className="eyebrow">SPACE OBJECTS</span><h2>Satellites <span className="count">{satellites.length.toString().padStart(2, '0')}</span></h2></div>
    </div>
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
    <div className="filter-row catalogue-orbits" role="group" aria-label="Orbit class">
      {['ALL', ...availableClasses].map((item) => <button key={item} className="filter"
        aria-pressed={activeCategory === item} onClick={() => setCategory(item)}>{item === 'ALL' ? 'Any orbit' : item}</button>)}
    </div>
    {hasFilters && <div className="active-filters" role="group" aria-label="Active search filters">
      {view !== 'All' && <button className="filter-chip" aria-label={`Remove ${view} filter`} onClick={() => {
        setView('All')
        searchInput.current?.focus()
      }}>{view}<X size={12} aria-hidden="true"/></button>}
      {activeCategory !== 'ALL' && <button className="filter-chip" aria-label={`Remove ${activeCategory} filter`} onClick={() => {
        setCategory('ALL')
        searchInput.current?.focus()
      }}>{activeCategory}<X size={12} aria-hidden="true"/></button>}
    </div>}
    <div className="section-label">CATALOGUE <span>{visibleSatellites.length} / {scopedSatellites.length}</span></div>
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
            <span className="sat-icon"><SatelliteIcon size={17} aria-hidden="true"/></span>
            <span className="sat-copy">
              <strong title={name}><SearchMatch text={name} query={query}/></strong>
              <small><SearchMatch text={`NORAD ${satellite.norad_id}`} query={query}/> <i>·</i> {satellite.category}
                {satellite.is_demo && <i>· SAMPLE</i>}
                {satellite.tle_stale && <i className="stale-list-label">· STALE TLE</i>}
              </small>
            </span>
            {selected && <Signal size={14} className="signal" aria-hidden="true"/>}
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
