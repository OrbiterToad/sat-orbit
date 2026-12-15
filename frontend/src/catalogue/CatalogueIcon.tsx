import { CloudSun, Earth, Navigation, Orbit, Rocket, Satellite as SatelliteIcon, Sun, Telescope } from 'lucide-react'
import type { MissionCollection, Satellite } from '../satelliteSearch'
import type { SurfaceKind } from '../deepSpace'
import { SurfaceIcon } from '../far/SurfaceIcons'

/** A space station: a long truss with two pairs of solar wings and a module in the middle. */
function StationIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12h20"/>
    <rect x="3" y="4" width="4" height="5"/>
    <rect x="3" y="15" width="4" height="5"/>
    <rect x="17" y="4" width="4" height="5"/>
    <rect x="17" y="15" width="4" height="5"/>
    <path d="M5 9v6M19 9v6"/>
    <rect x="10" y="9" width="4" height="6" rx="1"/>
  </svg>
}

// When a satellite sits in several mission groups, the first match here picks its icon.
const missionOrder: MissionCollection[] = ['stations', 'science', 'navigation', 'weather', 'earth-observation']
const missionTitles: Record<MissionCollection, string> = {
  stations: 'Space station', science: 'Telescope or science mission', navigation: 'Navigation satellite',
  weather: 'Weather satellite', 'earth-observation': 'Earth observation satellite',
}

export type CatalogueIconKind = MissionCollection | 'satellite' | 'L1' | 'L2' | 'deep' | 'planet' | SurfaceKind

export function catalogueIconKind(satellite: Satellite, far?: { surface?: SurfaceKind | null; planet?: boolean }): CatalogueIconKind {
  if (far?.surface) return far.surface
  if (satellite.category === 'L1' || satellite.category === 'L2') return satellite.category
  if (far) return far.planet ? 'planet' : 'deep'
  return missionOrder.find((id) => satellite.mission_collections?.includes(id)) ?? 'satellite'
}

const titles: Record<Exclude<CatalogueIconKind, MissionCollection>, string> = {
  satellite: 'Satellite', L1: 'Solar observer at Sun–Earth L1', L2: 'Telescope at Sun–Earth L2',
  deep: 'Deep-space probe', planet: 'Orbiter at another planet', rover: 'Rover', lander: 'Lander',
}

function Glyph({ kind }: { kind: CatalogueIconKind }) {
  const size = 16
  switch (kind) {
    case 'stations': return <StationIcon size={size}/>
    case 'science': case 'L2': return <Telescope size={size} aria-hidden="true"/>
    case 'navigation': return <Navigation size={size} aria-hidden="true"/>
    case 'weather': return <CloudSun size={size} aria-hidden="true"/>
    case 'earth-observation': return <Earth size={size} aria-hidden="true"/>
    case 'L1': return <Sun size={size} aria-hidden="true"/>
    case 'deep': return <Rocket size={size} aria-hidden="true"/>
    case 'planet': return <Orbit size={size} aria-hidden="true"/>
    case 'rover': case 'lander': return <SurfaceIcon kind={kind} size={size}/>
    default: return <SatelliteIcon size={size} aria-hidden="true"/>
  }
}

/** The small type icon at the start of each catalogue row. */
export function CatalogueIcon({ kind }: { kind: CatalogueIconKind }) {
  const title = kind in missionTitles ? missionTitles[kind as MissionCollection] : titles[kind as keyof typeof titles]
  return <span className="catalogue-icon" data-kind={kind} title={title} role="img" aria-label={title}><Glyph kind={kind}/></span>
}
