import { Rocket } from 'lucide-react'
import type { FlyAlongView } from './useFlyAlong'
import './fly-along.css'

/** Toolbar buttons: Fly along on or off and, while riding, which way to look. */
export function FlyAlongButtons({ view }: { view: FlyAlongView }) {
  if (!view.available) return null
  const { look, lookAt, leave, aheadName } = view
  return <div className="map-controls map-view-controls fly-along-controls" role="group" aria-label="Fly along">
    <button type="button" className="fly-along-toggle" aria-pressed={look !== null} title="Ride along with the spacecraft"
      onClick={() => look ? leave() : lookAt('earth')}><Rocket size={15} aria-hidden="true"/>Fly along</button>
    {look && <>
      <button type="button" aria-pressed={look === 'earth'} title="Look back at Earth" onClick={() => lookAt('earth')}>Earth</button>
      <button type="button" aria-pressed={look === 'ahead'} title={aheadName === 'Ahead' ? 'Look along its path' : `Look to ${aheadName}`}
        onClick={() => lookAt('ahead')}>{aheadName}</button>
    </>}
  </div>
}

/** One quiet line on what the camera is looking at. */
export function FlyAlongCaption({ view }: { view: FlyAlongView }) {
  if (!view.look) return null
  return <div className="fly-along-caption" data-model={view.modelShown}>{view.caption || 'Moving in on the spacecraft…'}
    {view.modelShown && <span>NASA 3D model · size and orientation are illustrative</span>}</div>
}
