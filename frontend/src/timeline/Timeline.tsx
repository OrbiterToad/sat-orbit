import { useEffect } from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { simulationSpeeds, speedLabel } from '../preferences'
import { SimulationTimePicker } from '../SimulationTimePicker'
import { Scrubber, type ScrubberRange } from './Scrubber'
import type { SimulationClock } from './useSimulationClock'
import './timeline.css'

type Range = ScrubberRange & { stepMs: number; stepName: string }
const DAY = 86_400
/**
 * Scrubber ranges, narrowest first. The timeline uses the narrowest that holds about 30 seconds of playback
 * either side at the current speed (±30 minutes at 1×), and at least ±6 months in the Sun-centred view,
 * where 30 minutes barely moves a planet.
 */
const ranges: Range[] = [
  { seconds: 1800, dragStep: 1, keyStep: 30, scale: 'minutes', stepMs: 60_000, stepName: 'minute', start: '−30 min', end: '+30 min', span: '30 minutes' },
  { seconds: 6 * 3600, dragStep: 10, keyStep: 300, scale: 'hours', stepMs: 600_000, stepName: '10 minutes', start: '−6 h', end: '+6 h', span: '6 hours' },
  { seconds: 3 * DAY, dragStep: 60, keyStep: 1800, scale: 'days', stepMs: 3_600_000, stepName: 'hour', start: '−3 d', end: '+3 d', span: '3 days' },
  { seconds: 182 * DAY, dragStep: 3600, keyStep: 21_600, scale: 'months', stepMs: DAY * 1000, stepName: 'day', start: '−6 mo', end: '+6 mo', span: '6 months' },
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
  const step = (direction: 1 | -1) => {
    setSimulationTime((value) => new Date(value.getTime() + direction * range.stepMs))
    setIsPlaying(false)
  }

  return <footer className="timeline" id="simulation-controls" role="group" aria-label="Simulation time" tabIndex={-1}>
    <div className="time-info">
      <button className="time-step" title={`Back one ${range.stepName}`} onClick={() => step(-1)}><SkipBack size={15}/></button>
      <button className="playback-toggle" title={isPlaying ? 'Pause' : 'Resume'} aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'} onClick={() => {
        if (isPlaying) setSimulationTime(currentAnimationTime())
        setIsPlaying(!isPlaying)
      }}>{isPlaying ? <Pause size={16}/> : <Play size={16}/>}</button>
      <button className="time-step" title={`Forward one ${range.stepName}`} onClick={() => step(1)}><SkipForward size={15}/></button>
      <select className="speed-select" aria-label="Simulation speed" value={speed} onChange={(event) => {
        const nextSpeed = simulationSpeeds[event.currentTarget.selectedIndex]
        if (nextSpeed === undefined) return
        setSimulationTime(currentAnimationTime())
        setSpeed(nextSpeed)
      }}>
        {simulationSpeeds.map((value) => <option key={value} value={value}>{speedLabel(value)}</option>)}
      </select>
    </div>
    <Scrubber range={range} center={scrubberAnchor ?? wallClock} centeredOnNow={scrubberAnchor === null} now={wallClock}
      time={simulationTime.getTime()} offset={scrubberOffset} glide={isPlaying && speed > 1} onScrub={(offset) => {
        setSimulationTime(new Date((scrubberAnchor ?? Date.now()) + offset * 1000))
        setIsPlaying(false)
      }}/>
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
