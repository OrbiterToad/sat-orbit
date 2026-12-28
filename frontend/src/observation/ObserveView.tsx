import { useLayoutEffect, useRef } from 'react'
import { Activity, Orbit, Search, Telescope } from 'lucide-react'
import { formatLocal } from '../format'
import { satelliteDisplayName, type Satellite } from '../satelliteSearch'
import { PassReminders } from './PassAlerts'
import { PassDetail } from './PassDetail'
import { passList, PassToolbar, type PassFilters } from './PassFilters'
import { StationControls } from './StationControls'
import type { GroundStations } from './useGroundStations'
import type { PassPredictions } from './usePassPredictions'
import './observe.css'

type Props = {
  stations: GroundStations
  globeReady: boolean
  onStartPicking: () => void
  target?: Satellite
  loading: boolean
  passes: PassPredictions
  filters: PassFilters
  at: Date
  simulated: boolean
  onCurrentTime: () => void
  onISS: () => void
  onSearch: () => void
  onViewOrbit: (id: number) => void
  selectedRise: string | null
  onSelect: (rise: string) => void
  scroll: { current: number }
}

/** One list and one detail. CSS puts the open row's detail alongside the list on desktop. */
export function ObserveView({ stations, globeReady, onStartPicking, target, loading, passes, filters,
  at, simulated, onCurrentTime, onISS, onSearch, onViewOrbit, selectedRise, onSelect, scroll }: Props) {
  const list = useRef<HTMLDivElement>(null)
  const { passWindow, passLoading, passError, refreshPasses } = passes
  const station = stations.activeStation
  const name = target && satelliteDisplayName(target)
  const result = passList(passWindow?.passes ?? [], at, filters)
  const selected = result.passes.find(pass => pass.rise_time === selectedRise) ?? result.passes[0]
  const status = !target ? (loading ? 'Loading satellites…' : 'Choose an Earth satellite using Quick switch.')
    : !station ? 'Choose or add a ground station to predict passes.'
    : passError || (passLoading || !passWindow ? 'Calculating upcoming passes…'
      : !result.hasRemaining ? 'No remaining passes in this 24-hour window.'
      : !selected ? 'No passes match these choices.' : '')

  useLayoutEffect(() => {
    const panel = list.current
    if (!panel) return
    if (!stations.stationNameInput.current) panel.focus({ preventScroll: true })
    panel.scrollTop = scroll.current
    return () => { scroll.current = panel.scrollTop }
  }, [scroll, stations.stationNameInput])

  return <section className="observe-screen" aria-label="Observe">
    <div className="observe-list" tabIndex={-1} ref={list}>
      <StationControls stations={stations} globeReady={globeReady} onStartPicking={onStartPicking}/>
      <div className="observe-heading">
        <h2>Upcoming passes</h2>
        <button type="button" className="icon-button" aria-label="Refresh predictions" disabled={!target || !station || passLoading} onClick={refreshPasses}><Activity size={16}/></button>
      </div>
      <button className="filter observe-target" onClick={onSearch} aria-haspopup="dialog" aria-label={name ? `Change satellite, currently ${name}` : 'Choose satellite'}>
        <Search size={16} aria-hidden="true"/>{name ?? 'Choose satellite'}
      </button>
      {target && <p className="observe-note">NORAD {target.norad_id} · 24 hours{target.is_demo ? ' · Sample data' : target.tle_stale ? ' · Stale elements' : ''}</p>}
      {simulated && <button type="button" className="filter" onClick={onCurrentTime}>Use current time</button>}
      {target && station && result.hasRemaining && <>
        {result.next && <p className="pass-countdown">{result.nextStatus}</p>}
        <PassToolbar filters={filters} hasSight={result.hasSight}/>
      </>}
      {status && <p className="observe-note observe-status" role="status">{status}</p>}
      {!target && !loading && <button className="filter" onClick={onISS}>Choose the ISS</button>}
      {station && target && name && !status && <ol className="upcoming-pass-list">
        {result.passes.map(pass => {
          const active = pass === selected
          return <li key={pass.rise_time}>
            <button type="button" className={`observe-row filter ${active ? 'active' : ''}`} aria-expanded={active}
              onClick={event => {
                const row = event.currentTarget
                onSelect(pass.rise_time)
                requestAnimationFrame(() => row.scrollIntoView({ block: 'nearest' }))
              }}>
              <span>{pass.already_visible_at_start ? 'Before window' : formatLocal(pass.rise_time, 'day-time-seconds')}
                <small>{result.markNext && pass === result.next ? 'Next pass · ' : ''}
                  {pass.sight === 'visible' ? 'Sunlit after dark' : pass.sight === 'shadow' ? 'In Earth’s shadow' : pass.sight === 'daylight' ? 'Daylight' : 'Above horizon'}</small>
              </span>
              <b>{pass.max_elevation_deg.toFixed(1)}°</b>
            </button>
            {active && <section className="observe-detail" aria-label="Selected pass">
              <div className="observe-heading"><h2>{name}</h2>
                <button type="button" className="filter" onClick={() => onViewOrbit(target.id)}><Orbit size={15}/>View orbit</button>
              </div>
              <PassDetail pass={pass} satelliteId={target.id} current={at.getTime()} leadMinutes={filters.leadMinutes}
                alertContext={{ satelliteName: name, stationName: station.name }}/>
            </section>}
          </li>
        })}
      </ol>}
      <PassReminders/>
    </div>
    {status && <div className="observe-empty" aria-hidden="true"><Telescope size={36} aria-hidden="true"/><h2>{name ?? 'Observe'}</h2><p>{status}</p></div>}
  </section>
}
