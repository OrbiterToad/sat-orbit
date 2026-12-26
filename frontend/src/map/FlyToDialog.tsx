import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { Navigation, X } from 'lucide-react'
import { isLagrangeTarget, type FarTarget } from '../lagrange'
import { DWARF_PLANETS, MAIN_BODIES, MOON_SYSTEMS, moonsOf, planetName } from '../far/planetBodies'
import { BodySwatch } from './BodySwatch'
import './fly-to.css'

type Destination = { key: string; label: string; target: FarTarget | null; current: boolean }

/**
 * "Fly to" button and window: every place the camera can go, in labelled groups,
 * so planets and moons are one click away from any view.
 */
export function FlyTo({ farTarget, onFarTarget, onGoHome, farView }: {
  farTarget: FarTarget | null
  onFarTarget: (target: FarTarget) => void
  onGoHome: () => void
  farView: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const planet = farTarget?.kind === 'planet' ? farTarget.planet : null
  const body = (key: string): Destination => ({ key, label: planetName(key), target: { kind: 'planet', planet: key }, current: planet === key })
  const groups: { title: string; items: Destination[] }[] = [
    { title: 'Sun and planets', items: MAIN_BODIES.filter((key) => key !== 'moon' && !DWARF_PLANETS.includes(key)).flatMap((key) => key === 'mars'
      // Earth sits between Venus and Mars; flying there returns to the Earth view.
      ? [{ key: 'earth', label: 'Earth', target: null, current: !farView }, body(key)] : [body(key)]) },
    // Always listed, also when the "Show dwarf planets" setting is off: the one flown to is then drawn on its own.
    { title: 'Dwarf planets', items: DWARF_PLANETS.map(body) },
    { title: 'Moon of Earth', items: [body('moon')] },
    ...MOON_SYSTEMS.map((key) => ({ title: `${moonsOf(key).length > 1 ? 'Moons' : 'Moon'} of ${planetName(key)}`, items: moonsOf(key).map(body) })),
    { title: 'Lagrange points', items: [{ key: 'lagrange', label: 'L1 and L2', target: { kind: 'point', point: 'both' } as FarTarget,
      current: isLagrangeTarget(farTarget) && farTarget.kind === 'point' }] },
  ]
  const go = (item: Destination) => {
    dialog.current?.close()
    if (item.target) onFarTarget(item.target)
    else onGoHome()
  }

  return <>
    <button type="button" className="map-controls fly-to-button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <Navigation size={14} aria-hidden="true"/>Fly to
    </button>
    {/* Outside the map toolbar, because on phones the toolbar's View menu that holds the button closes on click. */}
    {createPortal(<dialog ref={dialog} className="settings-modal fly-to-modal" aria-labelledby="fly-to-title" onClick={(event) => {
      // A click on the backdrop closes the window.
      if (event.target === event.currentTarget) {
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close()
      }
    }}>
      <header>
        <h2 id="fly-to-title">Fly to</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => dialog.current?.close()}><X size={17}/></button>
      </header>
      <p className="fly-to-hint">Pick a place to fly the camera there. Its facts and the spacecraft there open in Selected object.</p>
      {groups.map((group) => <section key={group.title} className="fly-to-group" aria-label={group.title}>
        <h3>{group.title}</h3>
        <div className="fly-to-grid">
          {group.items.map((item) => <button key={item.key} type="button" aria-current={item.current || undefined} onClick={() => go(item)}>
            <BodySwatch body={item.key}/>
            <span>{item.label}</span>
          </button>)}
        </div>
      </section>)}
    </dialog>, document.body)}
  </>
}
