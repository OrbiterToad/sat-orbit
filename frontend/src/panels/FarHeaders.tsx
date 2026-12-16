import type { ReactNode } from 'react'
import { deepGroupLabel, formatAu, type DeepSpacecraft } from '../deepSpace'
import { formatDistance, type LagrangeSpacecraft } from '../lagrange'
import { formatSignalDelay, signalSeconds } from '../SignalDelay'
import type { DeepLive, LagrangeLive } from '../far/farLive'

// Headers for far spacecraft, shown above the tabs; their detail panels load on demand.

export function DeepSpaceHeader({ spacecraft, live, share }: { spacecraft: DeepSpacecraft; live: DeepLive; share?: ReactNode }) {
  return <>
    <div className="object-title"><div>
      <h1>{spacecraft.name}</h1>
      <div className="object-sub">Horizons {spacecraft.id} <i>·</i> {deepGroupLabel(spacecraft.classification, spacecraft.surface)}
        {spacecraft.cospar_id && <> <i>·</i> {spacecraft.cospar_id}</>}</div>
    </div>{share}</div>
    <dl className="object-measurements">
      <div><dt>From Sun</dt><dd>{live ? formatAu(live.fromSun) : '—'}</dd></div>
      <div><dt>From Earth</dt><dd>{live ? formatAu(live.fromEarth) : '—'}</dd></div>
      <div><dt>Signal delay</dt><dd>{live ? formatSignalDelay(live.lightSeconds) : '—'}</dd></div>
    </dl>
  </>
}

export function LagrangeHeader({ spacecraft, live, share }: { spacecraft: LagrangeSpacecraft; live: LagrangeLive; share?: ReactNode }) {
  const pointDistance = spacecraft.classification === 'L1' ? live?.distanceFromL1 : live?.distanceFromL2
  return <>
    <div className="object-title">
      <div>
        <h1>{spacecraft.name}</h1>
        <div className="object-sub">Horizons {spacecraft.id} <i>·</i> Sun–Earth {spacecraft.classification}
          {spacecraft.cospar_id && <> <i>·</i> {spacecraft.cospar_id}</>}</div>
      </div>
      {share}
    </div>
    <dl className="object-measurements">
      <div><dt>From Earth</dt><dd>{live ? formatDistance(live.distanceFromEarth) : '—'}</dd></div>
      <div><dt>Signal delay</dt><dd>{live ? formatSignalDelay(signalSeconds(live.distanceFromEarth)) : '—'}</dd></div>
      <div><dt>From {spacecraft.classification}</dt><dd>{pointDistance != null ? formatDistance(pointDistance) : '—'}</dd></div>
    </dl>
  </>
}

