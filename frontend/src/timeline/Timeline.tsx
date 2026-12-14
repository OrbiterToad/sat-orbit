import { Activity, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { simulationSpeeds, speedLabel } from '../preferences'
import { SimulationTimePicker } from '../SimulationTimePicker'
import type { SimulationClock } from './useSimulationClock'

/** Playback, speed, the ±30 minute scrubber, the date picker and Return to now. */
export function Timeline({ clock }: { clock: SimulationClock }) {
  const {
    simulationTime, setSimulationTime, scrubberAnchor, setScrubberAnchor, wallClock, reducedMotion,
    isPlaying, setIsPlaying, speed, setSpeed, currentAnimationTime, viewingSimulatedTime,
  } = clock
  const scrubberOffset = Math.round((simulationTime.getTime() - (scrubberAnchor ?? wallClock)) / 1000)
  const sliderOffset = Math.max(-1800, Math.min(1800, scrubberOffset))
  const markerPercent = ((sliderOffset + 1800) / 3600) * 100

  return <footer className="timeline" id="simulation-controls" tabIndex={-1}>
    <div className="time-info"><Activity size={16}/><span>Simulation time</span><button className="time-step" title="Back one minute" onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()-60_000));setIsPlaying(false)}}><SkipBack size={12}/></button><button className="playback-toggle" title={isPlaying?'Pause':'Resume'} aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'} onClick={()=>{if(isPlaying)setSimulationTime(currentAnimationTime());setIsPlaying(!isPlaying)}}>{isPlaying?<Pause size={13}/>:<Play size={13}/>}</button><button className="time-step" title="Forward one minute" onClick={()=>{setSimulationTime((value)=>new Date(value.getTime()+60_000));setIsPlaying(false)}}><SkipForward size={12}/></button>
      <select className="speed-select" aria-label="Simulation speed" value={speed} onChange={(event) => {
        const nextSpeed = simulationSpeeds[event.currentTarget.selectedIndex]
        if (nextSpeed === undefined) return
        setSimulationTime(currentAnimationTime())
        setSpeed(nextSpeed)
      }}>
        {simulationSpeeds.map((value) => <option key={value} value={value}>{speedLabel(value)}</option>)}
      </select>
    </div>
    <div className="timeline-track"><span className="tick-label start">−30 min</span><div className="track-line"><i/><i/><i/><i/><i/><i/><i/><i/><i/><div className="time-marker" style={{left:`${markerPercent}%`}}><span/></div></div>
      <input className="timeline-slider" aria-label={scrubberAnchor === null
        ? 'Simulation time within 30 minutes of now'
        : 'Simulation time within 30 minutes of the chosen time'}
        type="range" min={-1800} max={1800} step={30} value={sliderOffset} onChange={(event) => {
          setSimulationTime(new Date((scrubberAnchor ?? Date.now()) + Number(event.target.value) * 1000))
          setIsPlaying(false)
        }}/>
      <span className="tick-label end">+30 min</span>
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
