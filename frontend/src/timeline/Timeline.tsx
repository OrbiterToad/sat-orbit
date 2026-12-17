import { useEffect } from 'react'
import { Activity, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { simulationSpeeds, speedLabel } from '../preferences'
import { SimulationTimePicker } from '../SimulationTimePicker'
import type { SimulationClock } from './useSimulationClock'

type Range = { seconds: number; step: number; stepMs: number; stepName: string; start: string; end: string; span: string }
const DAY = 86_400
/**
 * Scrubber ranges, narrowest first. The timeline uses the narrowest that holds about 30 seconds of playback
 * either side at the current speed (±30 minutes at 1×), and at least ±6 months in the Sun-centred view,
 * where 30 minutes barely moves a planet.
 */
const ranges: Range[] = [
  { seconds: 1800, step: 30, stepMs: 60_000, stepName: 'minute', start: '−30 min', end: '+30 min', span: '30 minutes' },
  { seconds: 6 * 3600, step: 300, stepMs: 600_000, stepName: '10 minutes', start: '−6 h', end: '+6 h', span: '6 hours' },
  { seconds: 3 * DAY, step: 1800, stepMs: 3_600_000, stepName: 'hour', start: '−3 d', end: '+3 d', span: '3 days' },
  { seconds: 30 * DAY, step: 3600, stepMs: DAY * 1000, stepName: 'day', start: '−30 d', end: '+30 d', span: '30 days' },
  { seconds: 182 * DAY, step: 3600, stepMs: DAY * 1000, stepName: 'day', start: '−6 mo', end: '+6 mo', span: '6 months' },
  { seconds: 730 * DAY, step: 6 * 3600, stepMs: 7 * DAY * 1000, stepName: 'week', start: '−2 yr', end: '+2 yr', span: '2 years' },
  { seconds: 1826 * DAY, step: DAY, stepMs: 30 * DAY * 1000, stepName: '30 days', start: '−5 yr', end: '+5 yr', span: '5 years' },
]
const SOLAR_MIN_SECONDS = 182 * DAY

function pickRange(speed: number, solarSystem: boolean) {
  const needed = Math.max(speed * 30, solarSystem ? SOLAR_MIN_SECONDS : 0)
  return ranges.find((range) => range.seconds >= needed) ?? ranges[ranges.length - 1]
}

/** Playback, speed, the scrubber, the date picker and Return to now. `solarSystem` widens the scrubber for the Sun-centred view. */
export function Timeline({ clock, solarSystem = false }: { clock: SimulationClock; solarSystem?: boolean }) {
  const {
    simulationTime, setSimulationTime, scrubberAnchor, setScrubberAnchor, wallClock, reducedMotion,
    isPlaying, setIsPlaying, speed, setSpeed, currentAnimationTime, viewingSimulatedTime,
  } = clock
  const scrubberOffset = Math.round((simulationTime.getTime() - (scrubberAnchor ?? wallClock)) / 1000)
  const range = pickRange(speed, solarSystem)
  // When playback or a step runs past the end, re-centre the scrubber on the simulation time
  // rather than leaving the thumb pinned at the edge.
  const outOfRange = Math.abs(scrubberOffset) > range.seconds
  useEffect(() => {
    if (outOfRange) setScrubberAnchor(simulationTime.getTime())
  }, [outOfRange, simulationTime, setScrubberAnchor])
  const sliderOffset = Math.max(-range.seconds, Math.min(range.seconds, scrubberOffset))
  const markerPercent = ((sliderOffset + range.seconds) / (2 * range.seconds)) * 100

  return <footer className="timeline" id="simulation-controls" tabIndex={-1}>
    <div className="time-info"><Activity size={16}/><span>Simulation time</span><button className="time-step" title={`Back one ${range.stepName}`} onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()-range.stepMs));setIsPlaying(false)}}><SkipBack size={12}/></button><button className="playback-toggle" title={isPlaying?'Pause':'Resume'} aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'} onClick={()=>{if(isPlaying)setSimulationTime(currentAnimationTime());setIsPlaying(!isPlaying)}}>{isPlaying?<Pause size={13}/>:<Play size={13}/>}</button><button className="time-step" title={`Forward one ${range.stepName}`} onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()+range.stepMs));setIsPlaying(false)}}><SkipForward size={12}/></button>
      <select className="speed-select" aria-label="Simulation speed" value={speed} onChange={(event) => {
        const nextSpeed = simulationSpeeds[event.currentTarget.selectedIndex]
        if (nextSpeed === undefined) return
        setSimulationTime(currentAnimationTime())
        setSpeed(nextSpeed)
      }}>
        {simulationSpeeds.map((value) => <option key={value} value={value}>{speedLabel(value)}</option>)}
      </select>
    </div>
    <div className="timeline-track"><span className="tick-label start">{range.start}</span><div className="track-line"><i/><i/><i/><i/><i/><i/><i/><i/><i/><div className="time-marker" style={{left:`${markerPercent}%`}}><span/></div></div>
      <input className="timeline-slider" aria-label={scrubberAnchor === null
        ? `Simulation time within ${range.span} of now`
        : `Simulation time within ${range.span} of the chosen time`}
        type="range" min={-range.seconds} max={range.seconds} step={range.step} value={sliderOffset} onChange={(event) => {
          setSimulationTime(new Date((scrubberAnchor ?? Date.now()) + Number(event.target.value) * 1000))
          setIsPlaying(false)
        }}/>
      <span className="tick-label end">{range.end}</span>
    </div>
    <div className="timeline-actions">
      <SimulationTimePicker currentTime={currentAnimationTime} onJump={(time) => {
        setSimulationTime(time)
        setScrubberAnchor(time.getTime())
        setIsPlaying(false)
      }}/>
      <button className="now-button" data-simulated={viewingSimulatedTime} onClick={() => {
        setSimulationTime(new Date())
        setScrubberAnchor(null)
        setSpeed(1)
        setIsPlaying(!reducedMotion)
      }}><span/> Return to now</button>
    </div>
  </footer>
}
