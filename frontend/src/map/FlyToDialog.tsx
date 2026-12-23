import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { Navigation, X } from 'lucide-react'
import { isLagrangeTarget, type FarTarget } from '../lagrange'
import { DWARF_PLANETS, MAIN_BODIES, MOON_SYSTEMS, moonsOf, planetName } from '../far/planetBodies'
import './fly-to.css'

/** A rough surface colour per body, for the round swatch on each button. */
const SWATCH: Record<string, string> = {
  sun: 'radial-gradient(circle at 35% 35%, #fff4c2, #ffb52e 55%, #e8741a)',
  mercury: 'radial-gradient(circle at 35% 35%, #c9c2b8, #8a837a 70%, #5d5852)',
  venus: 'radial-gradient(circle at 35% 35%, #f6e2b3, #d9b26f 70%, #a9844a)',
  earth: 'radial-gradient(circle at 35% 35%, #9fd3ff, #2f78c4 60%, #1d4f86)',
  moon: 'radial-gradient(circle at 35% 35%, #e4e4e4, #a3a3a3 70%, #6e6e6e)',
  mars: 'radial-gradient(circle at 35% 35%, #f0a273, #c4572b 65%, #8a3519)',
  jupiter: 'repeating-linear-gradient(180deg, #e8d3b0 0 3px, #c99a6b 3px 5px, #f1e3c8 5px 7px)',
  saturn: 'repeating-linear-gradient(180deg, #f3e2b6 0 3px, #d8bd85 3px 6px)',
  uranus: 'radial-gradient(circle at 35% 35%, #d6f6f8, #8fd4dc 65%, #5ea7b0)',
  neptune: 'radial-gradient(circle at 35% 35%, #a9c4ff, #3f63d6 65%, #263f96)',
  pluto: 'radial-gradient(circle at 35% 35%, #ead8c2, #c8b39a 65%, #8f7c66)',
  ceres: 'radial-gradient(circle at 35% 35%, #cfccc5, #96938d 70%, #5f5d59)',
  makemake: 'radial-gradient(circle at 35% 35%, #efc9b2, #c79f86 65%, #8a6450)',
  eris: 'radial-gradient(circle at 35% 35%, #ffffff, #dcdad6 65%, #a09e9a)',
  io: 'radial-gradient(circle at 35% 35%, #fff3a1, #e2c44f 65%, #b0862e)',
  europa: 'radial-gradient(circle at 35% 35%, #f4ece0, #cdbfa8 70%, #9b8b74)',
  titan: 'radial-gradient(circle at 35% 35%, #f6cf86, #d49a45 70%, #9c6a26)',
}
const swatch = (key: string) => SWATCH[key] ?? 'radial-gradient(circle at 35% 35%, #e6e9ec, #a9afb6 70%, #747a82)'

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
            <i className={`fly-to-swatch ${item.key === 'saturn' ? 'ringed' : ''} ${item.key === 'lagrange' ? 'lagrange' : ''}`}
              style={item.key === 'lagrange' ? undefined : { background: swatch(item.key) }} aria-hidden="true"/>
            <span>{item.label}</span>
          </button>)}
        </div>
      </section>)}
    </dialog>, document.body)}
  </>
}
