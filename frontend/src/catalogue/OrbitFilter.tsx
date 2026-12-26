import type { OrbitTag } from '../satelliteSearch'
import { anyPlace, orbitShapeLabels, placeOptionLabel, regions, sortSubs, type Place, type RegionFilter } from './orbitFilter'

type Props = {
  /** Every place that has at least one entry in the catalogue. */
  places: Place[]
  value: RegionFilter
  /** Orbit shapes (SSO, polar) Earth satellites have; listed as further choices under Earth orbit. */
  tags: OrbitTag[]
  activeTag: OrbitTag | 'ALL'
  onChange: (value: RegionFilter, tag: OrbitTag | 'ALL') => void
}

const placeKey = (region: string, sub: string, tag = 'ALL') => `${region}|${sub}|${tag}`

/** The place filter: one dropdown with every region as a group and the places inside it as its options. */
export function OrbitFilter({ places, value, tags, activeTag, onChange }: Props) {
  return <select aria-label="Where" value={placeKey(value.region, value.sub, activeTag)} data-active={value.region !== 'ALL'}
    onChange={(event) => {
      const [region, sub, tag] = event.target.value.split('|')
      onChange({ region, sub } as RegionFilter, tag as OrbitTag | 'ALL')
    }}>
    <option value={placeKey(anyPlace.region, anyPlace.sub)}>Anywhere</option>
    {regions.map(({ id, label }) => {
      const subs = sortSubs(id, [...new Set(places.filter((place) => place.region === id).map((place) => place.sub))])
      if (subs.length === 0) return null
      const shapes = id === 'earth' ? tags : []
      const all = <option key={id} value={placeKey(id, 'ALL')}>{placeOptionLabel(id, 'ALL')}</option>
      // A region with a single place needs no group around it.
      if (subs.length === 1 && shapes.length === 0) return all
      return <optgroup key={id} label={label}>
        {all}
        {subs.map((sub) => <option key={sub} value={placeKey(id, sub)}>{placeOptionLabel(id, sub)}</option>)}
        {shapes.map((tag) => <option key={tag} value={placeKey(id, 'ALL', tag)}>{orbitShapeLabels[tag]}</option>)}
      </optgroup>
    })}
  </select>
}
