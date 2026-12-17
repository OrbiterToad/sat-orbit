import { formatDate } from '../format'
import type { ReactNode } from 'react'
import { AU_KM, deepGroupLabel, formatAu, type DeepSpacecraft } from '../deepSpace'
import { formatDistance, type LagrangeSpacecraft } from '../lagrange'
import { formatSignalDelay, signalSeconds } from '../SignalDelay'
import type { DeepLive, LagrangeLive } from '../far/farLive'
import type { SurfaceSite } from '../far/surfaceSites'
import { surfaceLabel } from '../far/SurfaceIcons'
import { planetName } from '../far/planetBodies'
import { Measurements, ObjectTitle } from './HeaderParts'

// Headers for far spacecraft and landing sites, shown above the tabs; their detail panels load on demand.
// Line 2 matches the catalogue row ("Deep space · Horizons -239"); the strip holds three headline numbers.

/** A far distance: AU from 0.05 AU out, km closer in (the Moon, L1/L2). The other unit is the tooltip. */
const farDistance = (km: number) => km >= 0.05 * AU_KM ? formatAu(km) : formatDistance(km)
const farDistanceTitle = (km: number) => km >= 0.05 * AU_KM ? formatDistance(km) : undefined

export function DeepSpaceHeader({ spacecraft, live, share }: { spacecraft: DeepSpacecraft; live: DeepLive; share?: ReactNode }) {
  return <>
    <ObjectTitle name={spacecraft.name} where={deepGroupLabel(spacecraft.classification, spacecraft.surface)}
      id={`Horizons ${spacecraft.id}`} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null, title: live ? farDistanceTitle(live.fromEarth) : undefined },
      { label: 'Signal delay', value: live ? formatSignalDelay(live.lightSeconds) : null },
      { label: 'From Sun', value: live ? farDistance(live.fromSun) : null, title: live ? farDistanceTitle(live.fromSun) : undefined },
    ]}/>
  </>
}

export function LagrangeHeader({ spacecraft, live, share }: { spacecraft: LagrangeSpacecraft; live: LagrangeLive; share?: ReactNode }) {
  const pointDistance = spacecraft.classification === 'L1' ? live?.distanceFromL1 : live?.distanceFromL2
  return <>
    <ObjectTitle name={spacecraft.name} where={`Sun–Earth ${spacecraft.classification}`} id={`Horizons ${spacecraft.id}`} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? formatDistance(live.distanceFromEarth) : null },
      { label: 'Signal delay', value: live ? formatSignalDelay(signalSeconds(live.distanceFromEarth)) : null },
      { label: `From ${spacecraft.classification}`, value: pointDistance != null ? formatDistance(pointDistance) : null },
    ]}/>
  </>
}

/** A landing site: same header as a tracked rover, with its distance from its body's live position. */
export function SurfaceSiteHeader({ site, live, share }: { site: SurfaceSite; live: DeepLive; share?: ReactNode }) {
  return <>
    <ObjectTitle name={site.name} where={`${surfaceLabel(site.kind)} on ${planetName(site.body)}`} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null, title: live ? farDistanceTitle(live.fromEarth) : undefined },
      { label: 'Signal delay', value: live ? formatSignalDelay(live.lightSeconds) : null },
      { label: 'Landed', value: formatDate(site.landed) },
    ]}/>
  </>
}

/** The Sun, a planet or a moon: its kind, then distance from Earth, signal (or light) delay and distance from the Sun or its planet. */
export function BodyHeader({ planet, title, kind, live, parentDistance, share }: {
  planet: string; title: string; kind: string; live: DeepLive
  /** A moon of Jupiter or Saturn: km from its planet's centre. */
  parentDistance: { name: string; km: number } | null
  share?: ReactNode
}) {
  const sun = planet === 'sun'
  return <>
    <ObjectTitle name={title} where={kind} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null, title: live ? farDistanceTitle(live.fromEarth) : undefined },
      { label: sun ? 'Light time' : 'Signal delay', value: live ? formatSignalDelay(live.lightSeconds) : null },
      parentDistance ? { label: `From ${parentDistance.name}`, value: formatDistance(parentDistance.km) }
        : sun ? { label: 'Diameter', value: '1.39 million km' }
        : { label: 'From Sun', value: live ? farDistance(live.fromSun) : null, title: live ? farDistanceTitle(live.fromSun) : undefined },
    ]}/>
  </>
}
