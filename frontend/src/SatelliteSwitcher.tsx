import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Search, X } from 'lucide-react'
import { rankSatellites, satelliteDisplayName, type Satellite } from './satelliteSearch'
import { SearchMatch } from './SearchMatch'

type SwitcherProps = {
  satellites: Satellite[]
  recentIds: number[]
  currentId: number
  loading: boolean
  onSelect: (id: number) => void
}

export function SatelliteSwitcher({ satellites, recentIds, currentId, loading, onSelect }: SwitcherProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const matches = query.trim() ? rankSatellites(satellites, query).slice(0, 20)
    : [...new Set([...recentIds, currentId])].flatMap((id) =>
      satellites.filter((satellite) => satellite.id === id),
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

  function choose(id: number) {
    onSelect(id)
    dialog.current?.close()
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
      choose(active.id)
    }
  }

  return <>
    <button className="switcher-trigger" type="button" onClick={open}
      aria-haspopup="dialog" aria-keyshortcuts="/">
      <Search size={16} aria-hidden="true"/> <span>Quick switch</span><kbd aria-hidden="true">/</kbd>
    </button>
    <dialog ref={dialog} className="settings-modal switcher-dialog" aria-labelledby="switcher-title">
      <header>
        <h2 id="switcher-title">Quick switch satellite</h2>
        <form method="dialog"><button className="icon-button" aria-label="Close quick switch"><X size={17} aria-hidden="true"/></button></form>
      </header>
      <div className="search switcher-search">
        <Search size={16} aria-hidden="true"/>
        <input ref={input} role="combobox" aria-label="Find a satellite by name or NORAD ID"
          aria-autocomplete="list" aria-expanded="true" aria-controls="switcher-results"
          aria-activedescendant={active ? `switcher-option-${active.id}` : undefined}
          placeholder="Search name or NORAD ID…" value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0) }} onKeyDown={handleSearchKeys}/>
      </div>
      <p className="status-message" role="status">
        {loading ? 'Loading satellites…' : matches.length ? (query.trim() ? '' : 'Recent satellites') : 'No satellites match this search.'}
      </p>
      <ul id="switcher-results" className="switcher-results" role="listbox" aria-label="Satellites">
        {matches.map((satellite) => <li key={satellite.id} id={`switcher-option-${satellite.id}`}
          role="option" aria-selected={satellite.id === active?.id} onClick={() => choose(satellite.id)}>
          <strong><SearchMatch text={satelliteDisplayName(satellite)} query={query}/></strong>
          <small><SearchMatch text={`NORAD ${satellite.norad_id}`} query={query}/> · {satellite.category}</small>
        </li>)}
      </ul>
    </dialog>
  </>
}
