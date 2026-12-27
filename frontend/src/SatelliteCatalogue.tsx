import { formatNumber } from './format'
import { memo, useEffect, useRef, useState } from 'react'
import { SlidersHorizontal, Search, Star, X } from 'lucide-react'
import {
  featuredSatellites, missionCollections, orbitTagInfo, rankSatellites, satelliteDisplayName,
  type MissionCollection, type OrbitTag, type Satellite,
} from './satelliteSearch'
import { SearchMatch } from './SearchMatch'
import type { FarTarget, LagrangeList } from './lagrange'
import { deepGroupLabel, type DeepList, type SurfaceKind } from './deepSpace'
import { surfaceLabel } from './far/SurfaceIcons'
import { CatalogueIcon, catalogueIconKind } from './catalogue/CatalogueIcon'
import './catalogue/catalogue-icon.css'
import './catalogue/catalogue-row.css'
import './catalogue/orbit-filter.css'
import { SURFACE_SITES, siteId } from './far/surfaceSites'
import { planetName } from './far/planetBodies'
import { deepRowDetail, earthRowDetail, lagrangeRowDetail, orbitClassName } from './far/farRowDetail'
import { BodySwatch } from './map/BodySwatch'
import { useRowKeys } from './catalogue/useRowKeys'
import { OrbitFilter } from './catalogue/OrbitFilter'
import { buildBodyRows, buildFarRows, isFar, type FarRow } from './catalogue/farRows'
import { anyPlace, farPlace, matchesPlace, type Place, type RegionFilter } from './catalogue/orbitFilter'
/** The Sun, planets and moons only turn up in a search, so the list itself stays spacecraft. */
const bodyRows = buildBodyRows()
const isBody = (satellite: Satellite) => isFar(satellite) && satellite.far.target.kind === 'planet'
const orbitTags: OrbitTag[] = ['SSO', 'PO']
const missionIds = Object.keys(missionCollections) as MissionCollection[]
const isPayload = (satellite: Satellite) => !satellite.object_kind || satellite.object_kind === 'payload'
const catalogueViews = ['All', 'Featured', 'Recent', 'Favourites'] as const
const placeOf = (satellite: Satellite): Place => isFar(satellite) ? satellite.far.place : { region: 'earth', sub: satellite.category }

type CatalogueProps = {
  satellites: Satellite[]
  loading: boolean
  error: string
  selectedId: number
  favoriteIds: number[]
  onSelect: (id: number) => void
  onFavorite: (id: number) => void
  lagrange: LagrangeList | null
  lagrangeError: string
  farTarget: FarTarget | null
  deep: DeepList | null
  deepError: string
  onSelectFar: (target: FarTarget) => void
  /** Live distance line for the selected far spacecraft, matching its details panel. */
  selectedFarDetail?: string
  /** Reports the ids the list currently shows (NORAD ids, and negative Horizons ids for far spacecraft), for the globe's catalogue dots. */
  onVisibleIds?: (ids: number[]) => void
  /** Phones grow the sheet so the list still shows under the opened filters, or above the keyboard while searching. */
  onNeedRoom?: () => void
}

export const SatelliteCatalogue = memo(function SatelliteCatalogue({
  satellites, loading, error, selectedId, favoriteIds, onSelect, onFavorite,
  lagrange, lagrangeError, farTarget, deep, deepError, onSelectFar, selectedFarDetail, onVisibleIds, onNeedRoom,
}: CatalogueProps) {
  const [view, setView] = useState<(typeof catalogueViews)[number]>('All')
  const [query, setQuery] = useState('')
  const [place, setPlace] = useState<RegionFilter>(anyPlace)
  const [orbitTag, setOrbitTag] = useState<OrbitTag | 'ALL'>('ALL')
  const [mission, setMission] = useState<MissionCollection | 'ALL'>('ALL')
  // Phones fold the filters away so the list keeps its room; wide screens always show them.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const farRows: FarRow[] = buildFarRows(lagrange, deep).map((row) => selectedFarDetail && farTarget && 'id' in farTarget && farTarget.kind === row.far.target.kind && farTarget.id === row.id
    ? { ...row, far: { ...row.far, detail: selectedFarDetail } } : row)
  const searchInput = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const stopLiningUp = useRef(() => {})
  // Something picked elsewhere (the map, a link, the quick switch) is scrolled into view in the list, if it is there.
  const selectedKey = farTarget ? JSON.stringify(farTarget) : String(selectedId)
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const showSelected = () => {
      const row = list.querySelector<HTMLElement>('.satellite-row.selected')
      if (!row || list.clientHeight === 0) return
      const rowBox = row.getBoundingClientRect()
      const listBox = list.getBoundingClientRect()
      if (rowBox.top >= listBox.top && rowBox.bottom <= listBox.bottom) return
      list.scrollTop += rowBox.top - listBox.top - (listBox.height - rowBox.height) / 2
    }
    // On phones the list is squeezed almost flat behind the closed sheet, so it is lined up again as the sheet
    // opens, until the visitor moves the list themselves.
    const observer = new ResizeObserver(showSelected)
    const stop = () => observer.disconnect()
    observer.observe(list)
    list.addEventListener('pointerdown', stop)
    list.addEventListener('wheel', stop, { passive: true })
    stopLiningUp.current = stop
    return () => {
      stop()
      list.removeEventListener('pointerdown', stop)
      list.removeEventListener('wheel', stop)
    }
  }, [selectedKey, loading, deep, lagrange])
  useRowKeys(listRef, selectedKey)
  // A new search or filter starts at its first result.
  const resultsKey = [query, view, place.region, place.sub, orbitTag, mission].join('|')
  const shownResults = useRef(resultsKey)
  useEffect(() => {
    if (shownResults.current === resultsKey) return
    shownResults.current = resultsKey
    stopLiningUp.current()
    if (listRef.current) listRef.current.scrollTop = 0
  }, [resultsKey])
  const availableMissions = missionIds.filter((id) => satellites.some((satellite) => satellite.mission_collections?.includes(id)))
  const activeMission = mission !== 'ALL' && availableMissions.includes(mission) ? mission : 'ALL'
  const favorites = new Set(favoriteIds)
  // Rocket bodies and debris are always left out of the catalogue.
  const payloads = satellites.filter(isPayload)
  const allRows: Satellite[] = [...payloads, ...farRows]
  // Newest launch first: the COSPAR ID (year-launch number) counts up with each launch.
  const recentRows = allRows.filter((satellite) => satellite.recently_launched)
    .sort((left, right) => (right.cospar_id ?? '').localeCompare(left.cospar_id ?? ''))
  const availableViews = catalogueViews.filter((item) => item !== 'Recent' || recentRows.length > 0 || view === 'Recent')
  const placeKeys = new Map(allRows.map((satellite) => {
    const where = placeOf(satellite)
    return [`${where.region}:${where.sub}`, where]
  }))
  const places = [...placeKeys.values()]
  const activePlace: RegionFilter = place.region === 'ALL' || !places.some((where) => matchesPlace(where, place)) ? anyPlace : place
  // Orbit shapes (Sun-synchronous, polar) only describe Earth satellites, so they apply inside Earth orbit.
  const availableTags = orbitTags.filter((tag) => satellites.some((satellite) => satellite.orbit_tags?.includes(tag)))
  const activeTag = activePlace.region === 'earth' && orbitTag !== 'ALL' && availableTags.includes(orbitTag) ? orbitTag : 'ALL'
  const deepCategory = activePlace.region === 'deep' || activePlace.region === 'planet' || activePlace.region === 'surface'
  const farCategory = activePlace.region === 'lagrange' || deepCategory
  const scopedSatellites = view === 'Featured'
    ? [...featuredSatellites.keys()].flatMap((id) => allRows.filter((satellite) => satellite.id === id))
    : view === 'Recent' ? recentRows
    : view === 'Favourites' ? allRows.filter((satellite) => favorites.has(satellite.id)) : allRows
  const searchingAll = query.trim() !== '' && view === 'All' && activePlace.region === 'ALL' && activeMission === 'ALL'
  const searched = searchingAll ? [...scopedSatellites, ...bodyRows] : scopedSatellites
  const visibleSatellites = rankSatellites(
    searched.filter((satellite) =>
      matchesPlace(placeOf(satellite), activePlace) &&
      (activeTag === 'ALL' || Boolean(satellite.orbit_tags?.includes(activeTag))) &&
      (activeMission === 'ALL' || Boolean(satellite.mission_collections?.includes(activeMission)))),
    query,
  )
  const visibleIds = loading ? '' : visibleSatellites.filter((satellite) => !isBody(satellite)).map((satellite) => satellite.id).join(',')
  useEffect(() => {
    onVisibleIds?.(visibleIds ? visibleIds.split(',').map(Number) : [])
  }, [visibleIds, onVisibleIds])
  const activeFilterCount = [view !== 'All', activePlace.region !== 'ALL', activeMission !== 'ALL'].filter(Boolean).length
  const hasFilters = activeFilterCount > 0
  const farList = deepCategory ? deep : farCategory ? lagrange : null
  const farError = deepCategory ? deepError : farCategory ? lagrangeError : ''
  const farStatus = !farCategory ? '' : farError || (!farList ? 'Loading far-away spacecraft…' : farList.status === 'discovering'
    ? `Discovering spacecraft in JPL Horizons…${farList.progress?.total ? ` ${farList.progress.checked} of ${farList.progress.total} checked.` : ''}` : '')
  const message = loading ? 'Loading satellites…' : error ||
    (satellites.length === 0 ? 'No satellites are available from this source.' :
      view === 'Favourites' && favorites.size === 0 ? 'Star a satellite or spacecraft to add it to your favourites.' :
        scopedSatellites.length === 0 ? `No ${view === 'Favourites' ? 'favourites' : view === 'Recent' ? 'satellites launched in the last 30 days' : 'featured entries'} are available from this source.` :
          visibleSatellites.length === 0 ? hasFilters ? 'Nothing matches these filters.' : 'Nothing matches this search.' : '')

  function favoriteButton(id: number, name: string) {
    const favorite = favorites.has(id)
    return <button className="favorite-button" tabIndex={-1} aria-label={`Favourite ${name}`} aria-pressed={favorite}
      onClick={() => onFavorite(id)}>
      <Star size={16} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true"/>
    </button>
  }

  function clearFilters() {
    setView('All')
    setPlace(anyPlace)
    setOrbitTag('ALL')
    setMission('ALL')
    searchInput.current?.focus()
  }

  return <>
    <h2 className="panel-heading">Catalogue</h2>
    <div className="catalogue-search-row">
    <form className="search" role="search" onSubmit={(event) => {
      event.preventDefault()
      const top = visibleSatellites[0]
      if (!loading && query.trim() && top) {
        if (isFar(top)) onSelectFar(top.far.target)
        else onSelect(top.id)
      }
    }}>
      <Search size={16} aria-hidden="true"/>
      <input ref={searchInput} type="search" aria-label="Search the catalogue by name or ID" value={query}
        onFocus={onNeedRoom} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or ID…"/>
      {query && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => {
        setQuery('')
        searchInput.current?.focus()
      }}><X size={15} aria-hidden="true"/></button>}
    </form>
    <button type="button" className="filter filters-toggle" aria-expanded={filtersOpen} aria-controls="catalogue-filters"
      onClick={() => { if (!filtersOpen) onNeedRoom?.(); setFiltersOpen((open) => !open) }}>
      <SlidersHorizontal size={14} aria-hidden="true"/> Filters{activeFilterCount > 0 && <span className="filters-count">{activeFilterCount}</span>}
    </button>
    </div>
    <div className="catalogue-filters" id="catalogue-filters" data-open={filtersOpen}>
    <div className="catalogue-views" role="group" aria-label="Catalogue view">
      {availableViews.map((item) => <button key={item} className="filter" aria-pressed={view === item}
        onClick={() => { setView(item); setPlace(anyPlace) }}>{item}</button>)}
    </div>
    <div className="catalogue-selects">
      {availableMissions.length > 0 && <select aria-label="Mission" value={activeMission} data-active={activeMission !== 'ALL'}
        onChange={(event) => setMission(event.target.value as MissionCollection | 'ALL')}>
        <option value="ALL">All missions</option>
        {availableMissions.map((id) => <option key={id} value={id}>{missionCollections[id]}</option>)}
      </select>}
      <OrbitFilter places={places} value={activePlace} tags={availableTags} activeTag={activeTag}
        onChange={(where, tag) => { setPlace(where); setOrbitTag(tag) }}/>
    </div>
    </div>
    {/* "1,285 objects", "9 of 1,285 objects", "140 launched in the last 30 days". */}
    <div className="section-label" role="status">{!loading && <>{visibleSatellites.length < searched.length && `${formatNumber(visibleSatellites.length)} of `}{formatNumber(searched.length)} {
      view === 'Recent' ? 'launched in the last 30 days' : scopedSatellites.length === 1 ? 'object' : 'objects'}</>}</div>
    <div className="satellite-list" ref={listRef} role="group" aria-label="Catalogue results" aria-describedby="catalogue-keys">
      <p className="sr-only" id="catalogue-keys">Use the up and down arrow keys to move through the list.</p>
      <p className={`status-message empty-list ${error || farError ? 'status-message-error' : ''}`} role="status">{farStatus || message}</p>
      {/* An empty Favourites list has nothing to clear; its message says how to add one. */}
      {!loading && !error && hasFilters && satellites.length > 0 && visibleSatellites.length === 0 &&
        !(view === 'Favourites' && activeFilterCount === 1 && !query.trim()) &&
        <button className="filter clear-filters" onClick={clearFilters}>{query.trim() ? 'Search the whole catalogue' : 'Clear filters'}</button>}
      {!loading && visibleSatellites.map((satellite) => {
        if (isFar(satellite)) {
          const target = satellite.far.target
          const selected = farTarget?.kind === 'site' && target.kind === 'site' ? farTarget.site === target.site
            : farTarget?.kind === 'planet' && target.kind === 'planet' ? farTarget.planet === target.planet
            : farTarget?.kind === target.kind && 'id' in farTarget && 'id' in target && farTarget.id === target.id
          return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={satellite.id}>
            <button className="sat-card" tabIndex={-1} aria-pressed={selected} onClick={() => onSelectFar(target)}>
              {target.kind === 'planet' ? <span className="catalogue-icon"><BodySwatch body={target.planet}/></span> : <CatalogueIcon kind={catalogueIconKind(satellite, satellite.far)}/>}
              <strong className="satellite-name"><SearchMatch text={satellite.name} query={query}/></strong>
              <small className="satellite-row-details">
                <span className="row-where">{satellite.far.label}</span>
                {!satellite.far.site && target.kind !== 'planet' && <span className="satellite-id"><SearchMatch text={`Horizons ${satellite.id}`} query={query}/></span>}
              </small>
              {satellite.far.detail && <small className="satellite-row-fact">{satellite.far.detail}</small>}
            </button>
            {target.kind !== 'planet' && favoriteButton(satellite.id, satellite.name)}
          </div>
        }
        const name = satelliteDisplayName(satellite)
        const fact = earthRowDetail(satellite)
        // Boxed badges, only for facts beyond where it is: orbit types and data or object warnings.
        const badges = [
          satellite.recently_launched && <span key="new" className="row-badge row-badge-new"
           >New</span>,
          ...(satellite.orbit_tags ?? []).map((tag) => <span key={tag} className="row-badge">{tag}</span>),
          satellite.object_kind === 'rocket-body' && <span key="rocket" className="row-badge">Rocket body</span>,
          satellite.object_kind === 'debris' && <span key="debris" className="row-badge">Debris</span>,
          satellite.is_demo && <span key="sample" className="row-badge">Sample</span>,
          satellite.tle_stale && <span key="stale" className="row-badge row-badge-warn">Stale TLE</span>,
        ].filter(Boolean)
        const selected = !farTarget && selectedId === satellite.id
        return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={satellite.id}>
          <button className="sat-card" tabIndex={-1} aria-pressed={selected} onClick={() => onSelect(satellite.id)}>
            <CatalogueIcon kind={catalogueIconKind(satellite)}/>
            <strong className="satellite-name"><SearchMatch text={name} query={query}/></strong>
            <small className="satellite-row-details">
              <span className="row-where">{orbitClassName(satellite.category, satellite.inclination_deg)}</span>
              <span className="satellite-id"><span className="sr-only">NORAD </span><SearchMatch text={`${satellite.norad_id}`} query={query}/></span>
            </small>
            {(fact || badges.length > 0) && <small className="satellite-row-fact">
              {fact && <span>{fact}</span>}
              {badges.length > 0 && <span className="row-badges">{badges}</span>}
            </small>}
          </button>
          {favoriteButton(satellite.id, name)}
        </div>
      })}
    </div>
  </>
})
