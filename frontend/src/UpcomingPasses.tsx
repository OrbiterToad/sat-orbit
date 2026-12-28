import type { SkyPoint } from './PassSkyChart'
import type { PassAlertContext } from './observation/PassAlerts'
import { PassDetail } from './observation/PassDetail'
import { passList, PassToolbar, type PassFilters } from './observation/PassFilters'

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

export function UpcomingPasses({ satelliteId, predictions, at, alertContext, filters }: {
  satelliteId: number
  predictions: PassPrediction[]
  at: Date
  alertContext: PassAlertContext
  filters: PassFilters
}) {
  const { passes, next, markNext, nextStatus, hasSight, hasRemaining } = passList(predictions, at, filters)
  if (!hasRemaining) return <p className="pass-result">No remaining passes in this prediction window.</p>

  return <>
    {next && <p className="pass-countdown">{nextStatus}</p>}
    <PassToolbar filters={filters} hasSight={hasSight}/>
    {next ? <ol className="upcoming-pass-list">
        {passes.map((pass) => <li key={pass.rise_time}>
          {markNext && pass === next && <p className="pass-next-tag">Next pass</p>}
          <PassDetail pass={pass} satelliteId={satelliteId} alertContext={alertContext} current={at.getTime()} leadMinutes={filters.leadMinutes}/>
        </li>)}
      </ol> : <p className="pass-result">No passes match these choices.</p>}
  </>
}
