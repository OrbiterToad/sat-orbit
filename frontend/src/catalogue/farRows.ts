import { formatDate } from '../format'
import type { Satellite } from '../satelliteSearch'
import type { FarTarget, LagrangeList } from '../lagrange'
import { deepGroupLabel, type DeepList, type SurfaceKind } from '../deepSpace'
import { surfaceLabel } from '../far/SurfaceIcons'
import { SURFACE_SITES, siteId } from '../far/surfaceSites'
import { bodyKind, PLANET_BODIES, bodyInSentence, planetName } from '../far/planetBodies'
import { deepRowDetail, lagrangeRowDetail } from '../far/farRowDetail'
import { farPlace, type Place } from './orbitFilter'

/** A catalogue row for something beyond Earth orbit: an L1/L2 or deep-space craft, or a lander at its landing site. */
export type FarRow = Satellite & { far: { target: FarTarget; label: string; detail: string; place: Place; surface?: SurfaceKind | null; site?: boolean; planet?: boolean } }
export const isFar = (satellite: Satellite): satellite is FarRow => 'far' in satellite

/** Far-away spacecraft share the list; they carry their Horizons ID (negative, so it never clashes with NORAD). */
export function buildFarRows(lagrange: LagrangeList | null, deep: DeepList | null): FarRow[] {
  return [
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
        label: `${site.crewed ? 'Crewed landing' : surfaceLabel(site.kind)} on ${bodyInSentence(site.body)}`, detail: `landed ${formatDate(site.landed)}` },
    })),
  ]
}

/** The Sun, planets and moons, for the quick switcher (reached through Fly to and Selected object, not catalogue rows). Ids below -3,000,000. */
export function buildBodyRows(): FarRow[] {
  return Object.keys(PLANET_BODIES).map((key, index) => ({
    id: -3_000_000 - index, norad_id: -3_000_000 - index, name: planetName(key), category: 'Planet', tle_epoch: '', tle_age_hours: 0, tle_stale: false,
    far: { target: { kind: 'planet', planet: key } as FarTarget, place: { region: 'planet', sub: key } as Place, label: bodyKind(key), detail: '' },
  }))
}
