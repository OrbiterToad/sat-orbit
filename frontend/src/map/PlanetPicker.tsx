import { Orbit } from 'lucide-react'
import type { FarTarget } from '../lagrange'
import { PLANET_BODIES, planetName } from '../far/planetBodies'

/** "Go to planet" picker for the Sun-centred view; flies the camera to a true-size 3D planet. */
export function PlanetPicker({ farTarget, onFarTarget }: { farTarget: FarTarget | null; onFarTarget: (target: FarTarget) => void }) {
  const value = farTarget?.kind === 'planet' ? farTarget.planet : ''
  return <label className="map-controls planet-picker">
    <Orbit size={15} aria-hidden="true"/>
    <span className="sr-only">Go to planet</span>
    <select value={value} onChange={(event) => { if (event.target.value) onFarTarget({ kind: 'planet', planet: event.target.value }) }}>
      <option value="" disabled>Go to planet</option>
      {Object.keys(PLANET_BODIES).map((key) => <option key={key} value={key}>{planetName(key)}</option>)}
    </select>
  </label>
}
