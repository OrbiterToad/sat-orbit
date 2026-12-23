import { formatDate } from '../format'
import type { ReactNode } from 'react'
import { AU_KM, deepGroupLabel, type DeepSpacecraft } from '../deepSpace'
import { formatDistance, type LagrangeSpacecraft } from '../lagrange'
import { formatSignalDelay, signalSeconds } from '../SignalDelay'
import type { DeepLive, LagrangeLive } from '../far/farLive'
import type { SurfaceSite } from '../far/surfaceSites'
import { surfaceLabel } from '../far/SurfaceIcons'
import { bodyInSentence } from '../far/planetBodies'
import { Measurements, ObjectTitle } from './HeaderParts'
import { farDistance } from '../far/farRowDetail'

// Headers for far spacecraft and landing sites, shown above the tabs; their detail panels load on demand.
// Line 2 matches the catalogue row ("Deep space · Horizons -239"); the strip holds three headline numbers.

/** A far distance: AU from 0.05 AU out, km closer in (the Moon, L1/L2). The other unit is the tooltip. */
const farDistanceTitle = (km: number) => km >= 0.05 * AU_KM ? formatDistance(km) : undefined

export function DeepSpaceHeader({ spacecraft, live, share }: { spacecraft: DeepSpacecraft; live: DeepLive; share?: ReactNode }) {
  return <>
    <ObjectTitle name={spacecraft.name} where={deepGroupLabel(spacecraft.classification, spacecraft.surface)}
      id={`Horizons ${spacecraft.id}`} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null, title: live ? farDistanceTitle(live.fromEarth) : undefined },
      { label: 'From Sun', value: live ? farDistance(live.fromSun) : null, title: live ? farDistanceTitle(live.fromSun) : undefined },
      { label: 'Signal delay', value: live ? formatSignalDelay(live.lightSeconds) : null },
    ]}/>
  </>
}

export function LagrangeHeader({ spacecraft, live, share }: { spacecraft: LagrangeSpacecraft; live: LagrangeLive; share?: ReactNode }) {
  const pointDistance = spacecraft.classification === 'L1' ? live?.distanceFromL1 : live?.distanceFromL2
  return <>
    <ObjectTitle name={spacecraft.name} where={`Sun–Earth ${spacecraft.classification}`} id={`Horizons ${spacecraft.id}`} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? formatDistance(live.distanceFromEarth) : null },
      { label: `From ${spacecraft.classification}`, value: pointDistance != null ? formatDistance(pointDistance) : null },
      { label: 'Signal delay', value: live ? formatSignalDelay(signalSeconds(live.distanceFromEarth)) : null },
    ]}/>
  </>
}

/** A landing site: same header as a tracked rover, with its distance from its body's live position. */
export function SurfaceSiteHeader({ site, live, share }: { site: SurfaceSite; live: DeepLive; share?: ReactNode }) {
  return <>
    <ObjectTitle name={site.name} where={`${site.crewed ? 'Crewed landing' : surfaceLabel(site.kind)} on ${bodyInSentence(site.body)}`} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null, title: live ? farDistanceTitle(live.fromEarth) : undefined },
      { label: 'Landed', value: formatDate(site.landed) },
      { label: 'Signal delay', value: live ? formatSignalDelay(live.lightSeconds) : null },
    ]}/>
  </>
}

/** The Sun, a planet or a moon: its kind, then distance from Earth, distance from the Sun or its planet, and signal (or light) delay. */
export function BodyHeader({ planet, title, kind, live, parentDistance, share }: {
  planet: string; title: string; kind: string; live: DeepLive
  /** A moon of Jupiter, Saturn or Pluto: km from its planet's centre. */
  parentDistance: { name: string; km: number } | null
  share?: ReactNode
}) {
  const sun = planet === 'sun'
  return <>
    <ObjectTitle name={title} where={kind} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null, title: live ? farDistanceTitle(live.fromEarth) : undefined },
      parentDistance ? { label: `From ${parentDistance.name}`, value: formatDistance(parentDistance.km) }
        : sun ? { label: 'Diameter', value: '1.39 million km' }
        : { label: 'From Sun', value: live ? farDistance(live.fromSun) : null, title: live ? farDistanceTitle(live.fromSun) : undefined },
      { label: sun ? 'Light time' : 'Signal delay', value: live ? formatSignalDelay(live.lightSeconds) : null },
    ]}/>
  </>
}
