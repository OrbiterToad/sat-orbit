import { formatDirection, PassSkyChart } from '../PassSkyChart'
import { formatLocal } from '../format'
import { LocalTime } from '../LocalTime'
import { PassAlertActions, type PassAlertContext } from './PassAlerts'
import type { PassPrediction } from '../UpcomingPasses'

/** The few satellites bright enough to spot easily without binoculars: the Space Station, Tiangong and Hubble. */
const brightSatellites = new Set([25544, 48274, 20580])

/** Whether a pass is worth going outside for. */
function PassSight({ pass, bright }: { pass: PassPrediction; bright: boolean }) {
  if (!pass.sight) return null
  if (pass.sight !== 'visible' || !pass.visible_from || !pass.visible_until) {
    return <p className="pass-sight">Can’t be seen: {pass.sight === 'daylight' ? 'daylight' : 'in Earth’s shadow'}</p>
  }
  return <p className={`pass-sight ${bright ? 'pass-sight-visible' : ''}`}>
    {bright ? 'Visible' : 'Sunlit, but maybe too faint to see'} {formatLocal(pass.visible_from, 'time').replace(/ \S+$/, '')}–{formatLocal(pass.visible_until, 'time')}
  </p>
}

function PassTime({ value }: { value: string }) {
  return <LocalTime value={value} style="day-time-seconds"/>
}

export function PassDetail({ pass, satelliteId, alertContext, current, leadMinutes }: {
  pass: PassPrediction
  satelliteId: number
  alertContext: PassAlertContext
  current: number
  leadMinutes: number
}) {
  return <>
    <PassSight pass={pass} bright={brightSatellites.has(satelliteId)}/>
    <dl>
      <dt>Rise</dt><dd>{pass.already_visible_at_start ? 'Before window' : <PassTime value={pass.rise_time}/>}</dd>
      <dt>Peak</dt><dd>{pass.max_elevation_deg.toFixed(1)}° up{' · '}<PassTime value={pass.peak_time}/></dd>
      <dt>Peak direction</dt><dd>{formatDirection(pass.azimuth_at_peak_deg)}</dd>
      <dt>Set</dt><dd>{pass.set_time ? <PassTime value={pass.set_time}/> : 'Beyond window'}</dd>
    </dl>
    <PassAlertActions pass={pass} context={alertContext} leadMinutes={leadMinutes}/>
    {pass.sky_path && <PassSkyChart path={pass.sky_path} peakElevation={pass.max_elevation_deg} peakAzimuth={pass.azimuth_at_peak_deg} sets={pass.set_time !== null} alreadyUp={pass.already_visible_at_start} at={current}/>}
  </>
}
