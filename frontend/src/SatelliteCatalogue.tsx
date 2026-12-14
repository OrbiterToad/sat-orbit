import { memo, useState } from 'react'
import { Satellite as SatelliteIcon, Search, Signal, Star } from 'lucide-react'

export type Satellite = {
  id: number
  norad_id: number
  name: string
  category: string
  tle_epoch: string
  tle_age_hours: number
  tle_stale: boolean
  is_demo?: boolean
}

const featured = new Map([
  [25544, { name: 'International Space Station', aliases: 'ISS' }],
  [20580, { name: 'Hubble Space Telescope', aliases: 'HST Hubble' }],
  [48274, { name: 'Tiangong Space Station', aliases: 'CSS Tianhe' }],
  [25994, { name: 'Terra', aliases: 'EOS AM-1' }],
  [49260, { name: 'Landsat 9', aliases: 'Landsat' }],
  [41866, { name: 'GOES-16', aliases: 'GOES 16' }],
])
const orbitClasses = ['LEO', 'MEO', 'GEO', 'HEO']
const catalogueViews = ['All', 'Featured', 'Favorites'] as const

export function satelliteDisplayName(satellite: Satellite) {
  return featured.get(satellite.id)?.name ?? satellite.name
}

function searchTokens(text: string) {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? []
}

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
  const availableClasses = orbitClasses.filter((item) => satellites.some((satellite) => satellite.category === item))
  const activeCategory = availableClasses.includes(category) ? category : 'ALL'
  const favorites = new Set(favoriteIds)
  const terms = searchTokens(query)
  const scopedSatellites = view === 'Featured'
    ? [...featured.keys()].flatMap((id) => satellites.filter((satellite) => satellite.id === id))
    : view === 'Favorites' ? satellites.filter((satellite) => favorites.has(satellite.id)) : satellites
  const visibleSatellites = scopedSatellites.filter((satellite) => {
    if (activeCategory !== 'ALL' && satellite.category !== activeCategory) return false
    const details = featured.get(satellite.id)
    const searchable = searchTokens(`NORAD ${satellite.norad_id} ${satellite.name} ${details?.name ?? ''} ${details?.aliases ?? ''}`).join(' ')
    return terms.every((term) => searchable.includes(term))
  })
  const message = loading ? 'Loading satellites…' : error ||
    (satellites.length === 0 ? 'No satellites are available from this source.' :
      view === 'Favorites' && favorites.size === 0 ? 'Star a satellite to add it to your favorites.' :
        scopedSatellites.length === 0 ? `No ${view === 'Favorites' ? 'favorites' : 'featured satellites'} are available from this source.` :
          visibleSatellites.length === 0 ? 'No satellites match these filters.' : '')

  return <>
    <div className="panel-heading">
      <div><span className="eyebrow">SPACE OBJECTS</span><h2>Satellites <span className="count">{satellites.length.toString().padStart(2, '0')}</span></h2></div>
    </div>
    <label className="search">
      <Search size={16} aria-hidden="true"/>
      <input type="search" aria-label="Search by satellite name or NORAD ID" value={query}
        onChange={(event) => setQuery(event.target.value)} placeholder="Search name or NORAD ID…"/>
    </label>
    <div className="catalogue-views" role="group" aria-label="Catalogue view">
      {catalogueViews.map((item) => <button key={item} className="filter" aria-pressed={view === item}
        onClick={() => { setView(item); setCategory('ALL') }}>{item}</button>)}
    </div>
    <div className="filter-row catalogue-orbits" role="group" aria-label="Orbit class">
      {['ALL', ...availableClasses].map((item) => <button key={item} className="filter"
        aria-pressed={activeCategory === item} onClick={() => setCategory(item)}>{item === 'ALL' ? 'Any orbit' : item}</button>)}
    </div>
    <div className="section-label">CATALOGUE <span>{visibleSatellites.length} / {scopedSatellites.length}</span></div>
    {notice && <p className="status-message catalogue-notice" role="status">{notice}</p>}
    <div className="satellite-list">
      <p className={`status-message empty-list ${error ? 'status-message-error' : ''}`} role="status">{message}</p>
      {!loading && visibleSatellites.map((satellite) => {
        const name = satelliteDisplayName(satellite)
        const selected = selectedId === satellite.id
        const favorite = favorites.has(satellite.id)
        return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={satellite.id}>
          <button className="sat-card" aria-pressed={selected} onClick={() => onSelect(satellite.id)}>
            <span className="sat-icon"><SatelliteIcon size={17} aria-hidden="true"/></span>
            <span className="sat-copy">
              <strong title={name}>{name}</strong>
              <small>NORAD {satellite.norad_id} <i>·</i> {satellite.category}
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
