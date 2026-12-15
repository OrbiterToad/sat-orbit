import { Activity, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { simulationSpeeds, speedLabel } from '../preferences'
import { SimulationTimePicker } from '../SimulationTimePicker'
import type { SimulationClock } from './useSimulationClock'

/** Scrubber ranges: ±30 minutes near Earth, ±6 months in the Sun-centred view, where 30 minutes barely moves a planet. */
const ranges = {
  near: { seconds: 1800, step: 30, stepMs: 60_000, stepName: 'minute', start: '−30 min', end: '+30 min', span: '30 minutes' },
  solar: { seconds: 182 * 86_400, step: 3600, stepMs: 86_400_000, stepName: 'day', start: '−6 mo', end: '+6 mo', span: '6 months' },
}

/** Playback, speed, the scrubber, the date picker and Return to now. `solarSystem` widens the scrubber for the Sun-centred view. */
export function Timeline({ clock, solarSystem = false }: { clock: SimulationClock; solarSystem?: boolean }) {
  const {
    simulationTime, setSimulationTime, scrubberAnchor, setScrubberAnchor, wallClock, reducedMotion,
    isPlaying, setIsPlaying, speed, setSpeed, currentAnimationTime, viewingSimulatedTime,
  } = clock
  const scrubberOffset = Math.round((simulationTime.getTime() - (scrubberAnchor ?? wallClock)) / 1000)
  const range = solarSystem ? ranges.solar : ranges.near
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
