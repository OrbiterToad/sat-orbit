import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Search, X } from 'lucide-react'
import { rankSatellites, satelliteDisplayName, type Satellite } from './satelliteSearch'
import { orbitClassName } from './far/farRowDetail'
import { SearchMatch } from './SearchMatch'
import { buildBodyRows, isFar, type FarRow } from './catalogue/farRows'
import { CatalogueIcon, catalogueIconKind } from './catalogue/CatalogueIcon'
import { BodySwatch } from './map/BodySwatch'
import type { FarTarget } from './lagrange'

const bodyRows = buildBodyRows()

/** The Sun, planets and moons look as in Fly to; everything else has its catalogue row's icon. */
function ResultIcon({ item }: { item: Satellite }) {
  const far = isFar(item) ? item.far : undefined
  return far?.target.kind === 'planet' ? <BodySwatch body={far.target.planet}/> : <CatalogueIcon kind={catalogueIconKind(item, far)}/>
}

type SwitcherProps = {
  satellites: Satellite[]
  /** L1/L2 and deep-space craft and landing sites, as in the catalogue. The Sun, planets and moons are added here. */
  farRows: FarRow[]
  recentIds: number[]
  currentId: number
  loading: boolean
  onSelect: (id: number) => void
  onSelectFar: (target: FarTarget) => void
}

export function SatelliteSwitcher({ satellites, farRows, recentIds, currentId, loading, onSelect, onSelectFar }: SwitcherProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const pressedOutside = useRef(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const found = query.trim() ? rankSatellites([...satellites, ...farRows, ...bodyRows], query) : []
  const matches = query.trim() ? found.slice(0, 20)
    : [...new Set([...recentIds, currentId])].flatMap((id) =>
      [...satellites, ...farRows, ...bodyRows].filter((satellite) => satellite.id === id),
    ).slice(0, 8)
  const active = matches[Math.min(activeIndex, matches.length - 1)]

  function open() {
    const modal = dialog.current
    if (!modal || modal.open) return
    setQuery('')
    setActiveIndex(0)
    modal.showModal()
    input.current?.focus()
  }

  useEffect(() => {
    function handleShortcut(event: globalThis.KeyboardEvent) {
      if (event.key !== '/' || event.defaultPrevented || event.repeat || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey ||
        document.querySelector('dialog[open]')) return
      const target = event.target
      if (target instanceof HTMLElement &&
        (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return
      event.preventDefault()
      open()
    }
    document.addEventListener('keydown', handleShortcut)
    return () => document.removeEventListener('keydown', handleShortcut)
  }, [])

  useEffect(() => {
    if (dialog.current?.open && active) {
      document.getElementById(`switcher-option-${active.id}`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [active])

  // The on-screen keyboard covers the page without resizing it, so the window is told how much height is really visible.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () =>
      dialog.current?.style.setProperty('--visible-height', `${Math.round(viewport.height * viewport.scale)}px`)
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [])

  function choose(item: Satellite) {
    if (isFar(item)) onSelectFar(item.far.target)
    else onSelect(item.id)
    dialog.current?.close()
  }

  function isOutside(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return false
    const bounds = event.currentTarget.getBoundingClientRect()
    return event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom
  }

  function handleSearchKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (!active || event.nativeEvent.isComposing) return
    const index = Math.min(activeIndex, matches.length - 1)
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((index + direction + matches.length) % matches.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(active)
    }
  }

  return <>
    <button className="switcher-trigger" type="button" onClick={open}
      aria-haspopup="dialog" aria-keyshortcuts="/">
      <Search size={16} aria-hidden="true"/> <span>Quick switch</span><kbd aria-hidden="true">/</kbd>
    </button>
    <dialog ref={dialog} className="settings-modal switcher-dialog" aria-labelledby="switcher-title"
      // A click or tap outside closes the window, but dragging out of it (selecting the search text) does not.
      onPointerDown={(event) => { pressedOutside.current = isOutside(event) }}
      onClick={(event) => { if (pressedOutside.current && isOutside(event)) event.currentTarget.close() }}>
      <header>
        <h2 id="switcher-title">Quick switch</h2>
        <form method="dialog"><button className="icon-button" aria-label="Close quick switch"><X size={17} aria-hidden="true"/></button></form>
      </header>
      <div className="search switcher-search">
        <Search size={16} aria-hidden="true"/>
        <input ref={input} role="combobox" aria-label="Search the catalogue by name or ID"
          aria-autocomplete="list" aria-expanded="true" aria-controls="switcher-results"
          aria-activedescendant={active ? `switcher-option-${active.id}` : undefined}
          placeholder="Search name or ID…" value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0) }} onKeyDown={handleSearchKeys}/>
      </div>
      <p className="status-message" role="status">
        {loading ? 'Loading the catalogue…' : matches.length ? (query.trim() ? '' : 'Recently viewed') : 'Nothing matches this search.'}
      </p>
      <p className="sr-only" role="status">{!loading && found.length > 0 ? `${found.length} ${found.length === 1 ? 'match' : 'matches'}` : ''}</p>
      <ul id="switcher-results" className="switcher-results" role="listbox" aria-label="Catalogue matches">
        {matches.map((satellite) => <li key={satellite.id} id={`switcher-option-${satellite.id}`}
          role="option" aria-selected={satellite.id === active?.id} onClick={() => choose(satellite)}>
          <span className="switcher-icon"><ResultIcon item={satellite}/></span>
          <strong><SearchMatch text={satelliteDisplayName(satellite)} query={query}/></strong>
          <small>{isFar(satellite) ? satellite.far.label : <>{orbitClassName(satellite.category)} · <SearchMatch text={String(satellite.norad_id)} query={query}/></>}</small>
        </li>)}
      </ul>
    </dialog>
  </>
}
