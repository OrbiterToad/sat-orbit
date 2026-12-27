import { formatDate } from '../format'
import type { ReactNode } from 'react'
import { deepGroupLabel, type DeepSpacecraft } from '../deepSpace'
import { formatDistance, type LagrangeSpacecraft } from '../lagrange'
import { formatSignalDelay, signalSeconds } from '../SignalDelay'
import type { DeepLive, LagrangeLive } from '../far/farLive'
import type { SurfaceSite } from '../far/surfaceSites'
import { surfaceLabel } from '../far/SurfaceIcons'
import { bodyInSentence } from '../far/planetBodies'
import { TRACKED_LANDINGS } from '../far/trackedLandings'
import { Measurements, ObjectTitle } from './HeaderParts'
import { farDistance } from '../far/farRowDetail'

// Headers for far spacecraft and landing sites, shown above the tabs; their detail panels load on demand.
// Line 2 matches the catalogue row ("Deep space · Horizons -239"); the strip holds three headline numbers.

export function DeepSpaceHeader({ spacecraft, live, share }: { spacecraft: DeepSpacecraft; live: DeepLive; share?: ReactNode }) {
  const landed = TRACKED_LANDINGS[spacecraft.id]?.landed
  return <>
    <ObjectTitle name={spacecraft.name} where={deepGroupLabel(spacecraft.classification, spacecraft.surface)}
      id={`Horizons ${spacecraft.id}`} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null },
      // On a surface the landing date says more than the Sun's distance, as for the fixed landing sites.
      landed ? { label: 'Landed', value: formatDate(landed) } : { label: 'From Sun', value: live ? farDistance(live.fromSun) : null },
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
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null },
      { label: 'Landed', value: formatDate(site.landed) },
      { label: 'Signal delay', value: live ? formatSignalDelay(live.lightSeconds) : null },
    ]}/>
  </>
}

/** The Sun, a planet or a moon: its kind, then distance from Earth, distance from the Sun or its planet, and signal (or light) delay. */
export function BodyHeader({ planet, title, kind, live, parentDistance, share }: {
  planet: string; title: string; kind: string; live: DeepLive
  /** A moon of Mars, Jupiter, Saturn or Pluto: km from its planet's centre. */
  parentDistance: { name: string; km: number } | null
  share?: ReactNode
}) {
  const sun = planet === 'sun'
  return <>
    <ObjectTitle name={title} where={kind} share={share}/>
    <Measurements items={[
      { label: 'From Earth', value: live ? farDistance(live.fromEarth) : null },
      parentDistance ? { label: `From ${parentDistance.name}`, value: formatDistance(parentDistance.km) }
        : sun ? { label: 'Diameter', value: '1.39 million km' }
        : { label: 'From Sun', value: live ? farDistance(live.fromSun) : null },
      { label: sun ? 'Light time' : 'Signal delay', value: live ? formatSignalDelay(live.lightSeconds) : null },
    ]}/>
  </>
}
