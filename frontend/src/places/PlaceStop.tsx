import { X } from 'lucide-react'
import { PLACES } from './places'
import type { PlacesView } from './usePlaces'
import './places.css'

/** On arrival at one of the places: a line on what is showing, and the way to the next. */
export function PlaceStop({ places }: { places: PlacesView }) {
  if (places.stop === null) return null
  const next = (places.stop + 1) % PLACES.length
  return <section className="place-stop" aria-label="Place visited">
    <p role="status">{places.line}</p>
    <button type="button" className="place-stop-close" aria-label="Close" onClick={places.leaveStop}><X size={16}/></button>
    <div>
      <button type="button" onClick={places.show}>All places</button>
      <button type="button" className="place-stop-next" onClick={() => places.visit(next)}>Next: {PLACES[next].shortName}</button>
    </div>
  </section>
}
