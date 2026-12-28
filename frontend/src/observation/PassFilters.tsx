import { useState } from 'react'
import type { PassPrediction } from '../UpcomingPasses'
import { LeadTimeSelect, useLeadMinutes } from './PassAlerts'

function countdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return [hours && `${hours} h`, (hours || minutes) && `${minutes} min`, `${seconds % 60} s`].filter(Boolean).join(' ')
}

export function usePassFilters() {
  const [sort, setSort] = useState('rise')
  const [leadMinutes, setLeadMinutes] = useLeadMinutes()
  const [minimumPeak, setMinimumPeak] = useState(0)
  const [visibleOnly, setVisibleOnly] = useState(false)
  return { sort, setSort, leadMinutes, setLeadMinutes, minimumPeak, setMinimumPeak, visibleOnly, setVisibleOnly }
}

export type PassFilters = ReturnType<typeof usePassFilters>

/** The next pass is chronological even when the list is sorted by height. */
export function passList(predictions: PassPrediction[], at: Date, filters: PassFilters) {
  const { sort, minimumPeak, visibleOnly } = filters
  const current = at.getTime()
  const remaining = predictions.filter(({ set_time }) => set_time === null || Date.parse(set_time) > current)
    .sort((first, second) => Date.parse(first.rise_time) - Date.parse(second.rise_time))
  const hasSight = remaining.some((pass) => pass.sight)
  const filtered = remaining.filter((pass) => pass.max_elevation_deg >= minimumPeak && (!hasSight || !visibleOnly || pass.sight === 'visible'))
  const next = filtered[0]
  const passes = sort === 'peak'
    ? [...filtered].sort((first, second) => second.max_elevation_deg - first.max_elevation_deg)
    : filtered

  let nextStatus = 'Above the horizon now · sets beyond prediction window'
  if (next && Date.parse(next.rise_time) > current) nextStatus = `Next pass rises in ${countdown(Date.parse(next.rise_time) - current)}`
  else if (next?.set_time) nextStatus = `Above the horizon now · sets in ${countdown(Date.parse(next.set_time) - current)}`
  // Sorted by peak, the next pass may not be first, so it is marked.
  const markNext = sort === 'peak' && passes[0] !== next

  return { passes, next, markNext, nextStatus, hasSight, hasRemaining: remaining.length > 0 }
}

export function PassToolbar({ filters, hasSight }: { filters: PassFilters; hasSight: boolean }) {
  const { sort, setSort, leadMinutes, setLeadMinutes, minimumPeak, setMinimumPeak, visibleOnly, setVisibleOnly } = filters
  return <div className="pass-toolbar">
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
    {hasSight && <label>Show<select value={visibleOnly ? 'visible' : 'all'} onChange={(event) => setVisibleOnly(event.target.value === 'visible')}>
      <option value="all">All passes</option>
      <option value="visible">Sunlit after dark</option>
    </select></label>}
    <LeadTimeSelect value={leadMinutes} onChange={setLeadMinutes}/>
  </div>
}
