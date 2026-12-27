import { useState } from 'react'
import { formatDirection, PassSkyChart, type SkyPoint } from './PassSkyChart'
import { formatLocal } from './format'
import { LocalTime } from './LocalTime'
import { LeadTimeSelect, PassAlertActions, useLeadMinutes, type PassAlertContext } from './observation/PassAlerts'

export type PassPrediction = {
  rise_time: string
  peak_time: string
  set_time: string | null
  max_elevation_deg: number
  azimuth_at_peak_deg: number
  already_visible_at_start?: boolean
  sky_path?: SkyPoint[]
  /** In sunlight under a dark sky at some point ("visible"), or why not. Missing from an older backend. */
  sight?: 'visible' | 'daylight' | 'shadow'
  visible_from?: string | null
  visible_until?: string | null
}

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


function countdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return [hours && `${hours} h`, (hours || minutes) && `${minutes} min`, `${seconds % 60} s`].filter(Boolean).join(' ')
}

function PassTime({ value }: { value: string }) {
  return <LocalTime value={value} style="day-time-seconds"/>
}

export function UpcomingPasses({ satelliteId, predictions, at, alertContext }: { satelliteId: number; predictions: PassPrediction[]; at: Date; alertContext?: PassAlertContext }) {
  const [sort, setSort] = useState('rise')
  const [leadMinutes, setLeadMinutes] = useLeadMinutes()
  const [minimumPeak, setMinimumPeak] = useState(0)
  const [visibleOnly, setVisibleOnly] = useState(false)
  const current = at.getTime()
  const remaining = predictions.filter(({ set_time }) => set_time === null || Date.parse(set_time) > current)
    .sort((first, second) => Date.parse(first.rise_time) - Date.parse(second.rise_time))
  const filtered = remaining.filter((pass) => pass.max_elevation_deg >= minimumPeak && (!visibleOnly || pass.sight === 'visible'))
  const next = filtered[0]
  const passes = sort === 'peak'
    ? [...filtered].sort((first, second) => second.max_elevation_deg - first.max_elevation_deg)
    : filtered

  if (remaining.length === 0) return <p className="pass-result">No remaining passes in this prediction window.</p>

  let nextStatus = 'Above the horizon now · sets beyond prediction window'
  if (next && Date.parse(next.rise_time) > current) nextStatus = `Next pass rises in ${countdown(Date.parse(next.rise_time) - current)}`
  else if (next?.set_time) nextStatus = `Above the horizon now · sets in ${countdown(Date.parse(next.set_time) - current)}`
  // Sorted by peak, the next pass may not be first, so it is marked.
  const markNext = sort === 'peak' && passes[0] !== next

  return <>
    {next && <p className="pass-countdown">{nextStatus}</p>}
    <div className="pass-toolbar">
      <label>Sort by<select value={sort} onChange={(event) => setSort(event.target.value)}>
        <option value="rise">Earliest rise</option>
        <option value="peak">Highest peak</option>
      </select></label>
      <label>Minimum peak<select value={minimumPeak} onChange={(event) => setMinimumPeak(Number(event.target.value))}>
        <option value={0}>Any</option>
        <option value={20}>20°</option>
        <option value={40}>40°</option>
        <option value={60}>60°</option>
      </select></label>
      {remaining.some((pass) => pass.sight) && <label>Show<select value={visibleOnly ? 'visible' : 'all'} onChange={(event) => setVisibleOnly(event.target.value === 'visible')}>
        <option value="all">All passes</option>
        <option value="visible">Sunlit after dark</option>
      </select></label>}
      {alertContext && <LeadTimeSelect value={leadMinutes} onChange={setLeadMinutes}/>}
    </div>
    {next ? <ol className="upcoming-pass-list">
        {passes.map((pass) => <li key={pass.rise_time}>
          {markNext && pass === next && <p className="pass-next-tag">Next pass</p>}
          <PassSight pass={pass} bright={brightSatellites.has(satelliteId)}/>
          <dl>
            <dt>Rise</dt><dd>{pass.already_visible_at_start ? 'Before window' : <PassTime value={pass.rise_time}/>}</dd>
            <dt>Peak</dt><dd>{pass.max_elevation_deg.toFixed(1)}° up{' · '}<PassTime value={pass.peak_time}/></dd>
            <dt>Peak direction</dt><dd>{formatDirection(pass.azimuth_at_peak_deg)}</dd>
            <dt>Set</dt><dd>{pass.set_time ? <PassTime value={pass.set_time}/> : 'Beyond window'}</dd>
          </dl>
          {alertContext && <PassAlertActions pass={pass} context={alertContext} leadMinutes={leadMinutes}/>}
          {pass.sky_path && <PassSkyChart path={pass.sky_path} peakElevation={pass.max_elevation_deg} peakAzimuth={pass.azimuth_at_peak_deg} sets={pass.set_time !== null} alreadyUp={pass.already_visible_at_start} at={current}/>}
        </li>)}
      </ol> : <p className="pass-result">No passes match these choices.</p>}
  </>
}
