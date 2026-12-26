import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { PLACES } from './places'
import type { PlacesView } from './usePlaces'
import './places.css'

/** "Where to first?": picture cards that each fly somewhere. Opens on a first visit and from the Places button. */
export function PlacesDialog({ places, ready }: { places: PlacesView; ready: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const open = places.open && ready
  useEffect(() => {
    if (!open) return dialog.current?.close()
    if (!dialog.current?.open) dialog.current?.showModal()
    heading.current?.focus()
  }, [open])

  return <dialog ref={dialog} className="settings-modal places-dialog" aria-labelledby="places-title" onClose={() => { if (open) places.close() }}
    onClick={(event) => {
      // A click on the backdrop closes the window.
      if (event.target !== event.currentTarget) return
      const bounds = event.currentTarget.getBoundingClientRect()
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) places.close()
    }}>
    <header>
      <h2 id="places-title" ref={heading} tabIndex={-1}>Where to first?</h2>
      <button type="button" className="icon-button" aria-label="Close" onClick={places.close}><X size={17}/></button>
    </header>
    <div className="places-grid">
      {PLACES.map((place, index) => <button key={place.title} type="button" onClick={() => places.visit(index)}>
        {/* Only fetched once the window opens. */}
        {open && <img src={place.image} alt="" width={360} height={250}/>}
        <span>{place.title}</span>
      </button>)}
    </div>
  </dialog>
}
