import { Check } from 'lucide-react'
import { orbitTagInfo, type OrbitTag } from '../satelliteSearch'
import { anyPlace, orbitShapeLabels, regions, sortSubs, subLabel, type Place, type Region, type RegionFilter } from './orbitFilter'
import './orbit-filter.css'

type Props = {
  /** Every place that has at least one entry in the catalogue. */
  places: Place[]
  value: RegionFilter
  onChange: (value: RegionFilter) => void
  /** Orbit shapes (SSO, polar) Earth satellites have; they narrow Earth orbit and toggle on their own. */
  tags: OrbitTag[]
  activeTag: OrbitTag | 'ALL'
  onTag: (tag: OrbitTag | 'ALL') => void
}

/**
 * The orbit filter: one row of regions (Earth orbit, Lagrange, Deep space, At a planet, On a surface), and,
 * once a region is picked, a nested row with the places inside it. Earth orbit also offers the orbit shapes,
 * drawn as check toggles because they add to the orbit class rather than replace it.
 */
export function OrbitFilter({ places, value, onChange, tags, activeTag, onTag }: Props) {
  const available = regions.filter((region) => places.some((place) => place.region === region.id))
  const subsOf = (region: Region) => sortSubs(region, [...new Set(places.filter((place) => place.region === region).map((place) => place.sub))])
  const region = value.region
  const subs = region === 'ALL' ? [] : subsOf(region)
  const showSubs = region !== 'ALL' && subs.length > 1
  const showShapes = region === 'earth' && tags.length > 0
  return <div className="orbit-filter">
    <div className="orbit-regions" role="group" aria-label="Where">
      <button className="filter" aria-pressed={region === 'ALL'} onClick={() => onChange(anyPlace)}>Anywhere</button>
      {available.map((item) => <button key={item.id} className="filter" aria-pressed={region === item.id} title={item.title}
        onClick={() => onChange(region === item.id ? anyPlace : { region: item.id, sub: 'ALL' })}>{item.label}</button>)}
    </div>
    {(showSubs || showShapes) && <div className="orbit-places">
      {showSubs && <div className="orbit-place-row" role="group" aria-label={region === 'earth' ? 'Orbit class' : 'Place'}>
        <button className="filter" aria-pressed={value.sub === 'ALL'} onClick={() => onChange({ region, sub: 'ALL' })}>All</button>
        {subs.map((sub) => {
          const { label, title } = subLabel(region, sub)
          return <button key={sub} className="filter" aria-pressed={value.sub === sub} title={title}
            aria-label={label === title ? undefined : `${title} (${label})`}
            onClick={() => onChange({ region, sub: value.sub === sub ? 'ALL' : sub })}>{label}</button>
        })}
      </div>}
      {showShapes && <div className="orbit-shape-row" role="group" aria-label="Orbit shape">
        <span className="orbit-shape-label">Only</span>
        {tags.map((tag) => <button key={tag} className="orbit-shape" aria-pressed={activeTag === tag} title={orbitTagInfo[tag].description}
          onClick={() => onTag(activeTag === tag ? 'ALL' : tag)}>
          <span className="orbit-shape-box" aria-hidden="true">{activeTag === tag && <Check size={11} strokeWidth={3}/>}</span>
          {orbitShapeLabels[tag]}
        </button>)}
      </div>}
    </div>}
  </div>
}
