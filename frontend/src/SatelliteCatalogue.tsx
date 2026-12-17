import { formatDate } from './format'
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
import { SURFACE_SITES, siteId } from './far/surfaceSites'
import { planetName } from './far/planetBodies'
import { deepRowDetail, earthRowDetail, lagrangeRowDetail, orbitClassName } from './far/farRowDetail'
import { OrbitFilter } from './catalogue/OrbitFilter'
import { anyPlace, farPlace, matchesPlace, orbitShapeLabels, placeFilterLabel, type Place, type RegionFilter } from './catalogue/orbitFilter'
const orbitTags: OrbitTag[] = ['SSO', 'PO']
const missionIds = Object.keys(missionCollections) as MissionCollection[]
const isPayload = (satellite: Satellite) => !satellite.object_kind || satellite.object_kind === 'payload'
const catalogueViews = ['All', 'Featured', 'Recent', 'Favorites'] as const
const viewTitles: Partial<Record<(typeof catalogueViews)[number], string>> = { Recent: 'Launched in the last 30 days' }
type FarRow = Satellite & { far: { target: FarTarget; label: string; detail: string; place: Place; surface?: SurfaceKind | null; site?: boolean; planet?: boolean } }
const isFar = (satellite: Satellite): satellite is FarRow => 'far' in satellite
const placeOf = (satellite: Satellite): Place => isFar(satellite) ? satellite.far.place : { region: 'earth', sub: satellite.category }

type CatalogueProps = {
  satellites: Satellite[]
  loading: boolean
  error: string
  notice: string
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
}

export const SatelliteCatalogue = memo(function SatelliteCatalogue({
  satellites, loading, error, notice, selectedId, favoriteIds, onSelect, onFavorite,
  lagrange, lagrangeError, farTarget, deep, deepError, onSelectFar, selectedFarDetail, onVisibleIds,
}: CatalogueProps) {
  const [view, setView] = useState<(typeof catalogueViews)[number]>('All')
  const [query, setQuery] = useState('')
  const [place, setPlace] = useState<RegionFilter>(anyPlace)
  const [orbitTag, setOrbitTag] = useState<OrbitTag | 'ALL'>('ALL')
  const [mission, setMission] = useState<MissionCollection | 'ALL'>('ALL')
  // Phones fold the filters away so the list keeps its room; wide screens always show them.
  const [filtersOpen, setFiltersOpen] = useState(false)
  // Far-away spacecraft share the list; they carry their Horizons ID (negative, so it never clashes with NORAD).
  const farRows: FarRow[] = [
    ...(lagrange?.spacecraft ?? []).map((item) => ({
      id: item.id, norad_id: item.id, name: item.name, aliases: item.aliases, category: item.classification, tle_epoch: '', tle_age_hours: 0, tle_stale: false,
      far: { target: { kind: 'spacecraft', id: item.id } as FarTarget, place: farPlace(item.classification), label: `Sun–Earth ${item.classification}`,
        detail: item.distance_from_earth_km != null ? lagrangeRowDetail(item.distance_from_earth_km) : '' },
    })),
    ...(deep?.spacecraft ?? []).map((item) => ({
      id: item.id, norad_id: item.id, name: item.name, aliases: item.aliases, category: item.surface ? 'RV' : 'DS', tle_epoch: '', tle_age_hours: 0, tle_stale: false,
      far: { target: { kind: 'deep', id: item.id } as FarTarget, place: farPlace(item.classification, item.surface), surface: item.surface, planet: item.classification !== 'deep-space',
        label: deepGroupLabel(item.classification, item.surface),
        detail: item.distance_from_earth_km != null ? deepRowDetail(item.distance_from_earth_km) : '' },
    })),
    // Landers and rovers at published landing sites (not tracked by Horizons) get ids below -2,000,000.
    ...SURFACE_SITES.map((site, index) => ({
      id: -2_000_000 - index, norad_id: -2_000_000 - index, name: site.name, category: 'RV', tle_epoch: '', tle_age_hours: 0, tle_stale: false,
      far: { target: { kind: 'site', site: siteId(site) } as FarTarget, place: { region: 'surface', sub: site.body } as Place, surface: site.kind, site: true,
        label: `${surfaceLabel(site.kind)} on ${planetName(site.body)}`, detail: `landed ${formatDate(site.landed)}` },
    })),
  ].map((row) => selectedFarDetail && farTarget && 'id' in farTarget && farTarget.kind === row.far.target.kind && farTarget.id === row.id
    ? { ...row, far: { ...row.far, detail: selectedFarDetail } } : row)
  const searchInput = useRef<HTMLInputElement>(null)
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
    : view === 'Favorites' ? allRows.filter((satellite) => favorites.has(satellite.id)) : allRows
  const visibleSatellites = rankSatellites(
    scopedSatellites.filter((satellite) =>
      matchesPlace(placeOf(satellite), activePlace) &&
      (activeTag === 'ALL' || Boolean(satellite.orbit_tags?.includes(activeTag))) &&
      (activeMission === 'ALL' || Boolean(satellite.mission_collections?.includes(activeMission)))),
    query,
  )
  const visibleIds = loading ? '' : visibleSatellites.map((satellite) => satellite.id).join(',')
  useEffect(() => {
    onVisibleIds?.(visibleIds ? visibleIds.split(',').map(Number) : [])
  }, [visibleIds, onVisibleIds])
  const activeFilterCount = [view !== 'All', activePlace.region !== 'ALL', activeTag !== 'ALL', activeMission !== 'ALL'].filter(Boolean).length
  const hasFilters = activeFilterCount > 0
  const farList = deepCategory ? deep : farCategory ? lagrange : null
  const farError = deepCategory ? deepError : farCategory ? lagrangeError : ''
  const farStatus = !farCategory ? '' : farError || (!farList ? 'Loading far-away spacecraft…' : farList.status === 'discovering'
    ? `Discovering spacecraft in JPL Horizons…${farList.progress?.total ? ` ${farList.progress.checked} of ${farList.progress.total} checked.` : ''}` : '')
  const message = loading ? 'Loading satellites…' : error ||
    (satellites.length === 0 ? 'No satellites are available from this source.' :
      view === 'Favorites' && favorites.size === 0 ? 'Star a satellite or spacecraft to add it to your favorites.' :
        scopedSatellites.length === 0 ? `No ${view === 'Favorites' ? 'favorites' : view === 'Recent' ? 'satellites launched in the last 30 days' : 'featured entries'} are available from this source.` :
          visibleSatellites.length === 0 ? 'Nothing matches these filters.' : '')

  function favoriteButton(id: number, name: string) {
    const favorite = favorites.has(id)
    return <button className="favorite-button" aria-label={`Favorite ${name}`} aria-pressed={favorite}
      title={favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => onFavorite(id)}>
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

  function filterChip(label: string, onRemove: () => void) {
    return <button key={label} className="filter-chip" aria-label={`Remove ${label} filter`} onClick={() => {
      onRemove()
      searchInput.current?.focus()
    }}>{label}<X size={12} aria-hidden="true"/></button>
  }

  return <>
    <h2 className="panel-heading">Catalogue <span className="count">{(payloads.length + farRows.length).toString().padStart(2, '0')}</span></h2>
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
        onChange={(event) => setQuery(event.target.value)} placeholder="Search name or ID…"/>
      {query && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => {
        setQuery('')
        searchInput.current?.focus()
      }}><X size={15} aria-hidden="true"/></button>}
    </form>
    <button type="button" className="filter filters-toggle" aria-expanded={filtersOpen} aria-controls="catalogue-filters"
      onClick={() => setFiltersOpen((open) => !open)}>
      <SlidersHorizontal size={14} aria-hidden="true"/> Filters{activeFilterCount > 0 && <span className="filters-count">{activeFilterCount}</span>}
    </button>
    </div>
    <div className="catalogue-filters" id="catalogue-filters" data-open={filtersOpen}>
    <div className="catalogue-views" role="group" aria-label="Catalogue view">
      {availableViews.map((item) => <button key={item} className="filter" aria-pressed={view === item} title={viewTitles[item]}
        onClick={() => { setView(item); setPlace(anyPlace) }}>{item}</button>)}
    </div>
    {availableMissions.length > 0 && <label className="mission-select">
      <span>Mission</span>
      <select value={activeMission} onChange={(event) => setMission(event.target.value as MissionCollection | 'ALL')}>
        <option value="ALL">All missions</option>
        {availableMissions.map((id) => <option key={id} value={id}>{missionCollections[id]}</option>)}
      </select>
    </label>}
    <OrbitFilter places={places} value={activePlace} onChange={setPlace}
      tags={availableTags} activeTag={activeTag} onTag={setOrbitTag}/>
    </div>
    {hasFilters && <div className="active-filters" role="group" aria-label="Active search filters">
      {view !== 'All' && filterChip(view === 'Recent' ? 'Launched in the last 30 days' : view, () => setView('All'))}
      {activeMission !== 'ALL' && filterChip(missionCollections[activeMission], () => setMission('ALL'))}
      {activePlace.region !== 'ALL' && filterChip(placeFilterLabel(activePlace), () => setPlace(anyPlace))}
      {activeTag !== 'ALL' && filterChip(orbitShapeLabels[activeTag], () => setOrbitTag('ALL'))}
    </div>}
    <div className="section-label">Catalogue <span>{visibleSatellites.length} / {scopedSatellites.length}</span></div>
    {notice && <p className="status-message catalogue-notice" role="status">{notice}</p>}
    <div className="satellite-list">
      <p className={`status-message empty-list ${error || farError ? 'status-message-error' : ''}`} role="status">{farStatus || message}</p>
      {!loading && !error && hasFilters && satellites.length > 0 && visibleSatellites.length === 0 &&
        <button className="filter clear-filters" onClick={clearFilters}>{query.trim() ? 'Search the whole catalogue' : 'Clear filters'}</button>}
      {!loading && visibleSatellites.map((satellite) => {
        if (isFar(satellite)) {
          const target = satellite.far.target
          const selected = farTarget?.kind === 'site' && target.kind === 'site' ? farTarget.site === target.site
            : farTarget?.kind === target.kind && 'id' in farTarget && 'id' in target && farTarget.id === target.id
          return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={satellite.id}>
            <button className="sat-card" aria-pressed={selected} onClick={() => onSelectFar(target)}>
              <CatalogueIcon kind={catalogueIconKind(satellite, satellite.far)}/>
              <strong className="satellite-name" title={satellite.name}><SearchMatch text={satellite.name} query={query}/></strong>
              <small className="satellite-row-details">
                <span className="row-where">{satellite.far.label}</span>
                {!satellite.far.site && <span className="satellite-id"><SearchMatch text={`Horizons ${satellite.id}`} query={query}/></span>}
              </small>
              {satellite.far.detail && <small className="satellite-row-fact">{satellite.far.detail}</small>}
            </button>
            {favoriteButton(satellite.id, satellite.name)}
          </div>
        }
        const name = satelliteDisplayName(satellite)
        const fact = earthRowDetail(satellite)
        // Boxed badges, only for facts beyond where it is: orbit types and data or object warnings.
        const badges = [
          satellite.recently_launched && <span key="new" className="row-badge row-badge-new"
            title={`Launched in the last 30 days${satellite.cospar_id ? ` (launch ${satellite.cospar_id})` : ''}`}>New</span>,
          ...(satellite.orbit_tags ?? []).map((tag) => <span key={tag} className="row-badge" title={orbitTagInfo[tag].label}>{tag}</span>),
          satellite.object_kind === 'rocket-body' && <span key="rocket" className="row-badge">Rocket body</span>,
          satellite.object_kind === 'debris' && <span key="debris" className="row-badge">Debris</span>,
          satellite.is_demo && <span key="sample" className="row-badge" title="Sample orbit data, not live">Sample</span>,
          satellite.tle_stale && <span key="stale" className="row-badge row-badge-warn" title="The orbit data is old, so the position may be off">Stale TLE</span>,
        ].filter(Boolean)
        const selected = !farTarget && selectedId === satellite.id
        return <div className={`satellite-row ${selected ? 'selected' : ''}`} key={satellite.id}>
          <button className="sat-card" aria-pressed={selected} onClick={() => onSelect(satellite.id)}>
            <CatalogueIcon kind={catalogueIconKind(satellite)}/>
            <strong className="satellite-name" title={name}><SearchMatch text={name} query={query}/></strong>
            <small className="satellite-row-details">
              <span className="row-where">{orbitClassName(satellite.category)}</span>
              <span className="satellite-id"><SearchMatch text={`NORAD ${satellite.norad_id}`} query={query}/></span>
            </small>
            {(fact || badges.length > 0) && <small className="satellite-row-fact">
              {fact && <span>{fact}</span>}
              {badges}
            </small>}
          </button>
          {favoriteButton(satellite.id, name)}
        </div>
      })}
    </div>
  </>
})
