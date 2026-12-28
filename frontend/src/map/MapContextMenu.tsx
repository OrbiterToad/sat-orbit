import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Cartesian2 } from 'cesium'
import type { FarRow } from '../catalogue/farRows'
import { body, exploreBody, exploreCraft, dwarfPlanets, planets, type Destination } from './mapDestinations'
import { ArrowLeft, ChevronRight, Images, MapPin, Moon, Navigation, Rocket, Check, Crosshair, Earth, Focus, Home, Info, Layers, Link2, Orbit, Route, Satellite, Sparkles, Star, type LucideIcon } from 'lucide-react'
import { setSatelliteLinkParams } from '../SatelliteShare'
import type { DataSource } from '../preferences'
import type { DisplaySettings } from '../settings/useDisplaySettings'
import type { FarTarget } from '../lagrange'
import { bodyInSentence, planetName } from '../far/planetBodies'
import { pickFarTarget } from '../far/useFarView'
import { REFERENCE_STARS } from './starCatalogue'
import { homeView } from './useGlobe'
import type { MapOverlayProps } from './MapOverlay'
import { visibleTop } from './globeFraming'
import { useMapPress } from './useMapPress'
import './map-context.css'

export type ContextActions = {
  settings: DisplaySettings
  dots: { pick: (position: Cartesian2) => number | null }
  selectSatellite: (id: number) => void
  satelliteName: (id: number) => string
  farRows: FarRow[]
  favoriteIds: number[]
  toggleFavorite: (id: number) => void
  openImages: (id: number, far: FarTarget | null) => void
  selectedId: number
  dataSource: DataSource
}

type Target =
  | { kind: 'map'; earth?: boolean }
  | { kind: 'star'; index: number }
  | { kind: 'satellite'; id: number }
  | { kind: 'far'; target: FarTarget; name: string }

function pick(props: MapOverlayProps, point: Cartesian2, marker: boolean): Target {
  const { globe, context, farView, farTarget, markerLabel } = props
  if (marker) return farTarget ? { kind: 'far', target: farTarget, name: markerLabel } : { kind: 'satellite', id: context.selectedId }
  const index = globe.starLabelsRef.current?.starAt(point)
  if (index != null) return { kind: 'star', index }
  if (farView) {
    const target = pickFarTarget(globe.viewerRef.current!, point, true)
    if (target === 'earth') return { kind: 'map', earth: true }
    if (target?.kind === 'planet') return { kind: 'far', target, name: planetName(target.planet) }
    if (target?.kind === 'spacecraft' || target?.kind === 'deep') return { kind: 'far', target, name: context.farRows.find(row => row.id === target.id)?.name ?? 'Spacecraft' }
  } else {
    const id = context.dots.pick(point)
    if (id != null) return { kind: 'satellite', id }
    return { kind: 'map', earth: Boolean(globe.viewerRef.current?.camera.pickEllipsoid(point)) }
  }
  return { kind: 'map' }
}

const sameTarget = (one: FarTarget, other: FarTarget | null) => JSON.stringify(one) === JSON.stringify(other)

type Item = { label: string; icon: LucideIcon; note?: string } & (
  | { run: () => void; checked?: boolean; children?: never }
  | { children: Item[]; checked?: never; run?: never }
)

function menuItems(props: MapOverlayProps, hit: Target, close: () => void, setFeedback: (message: string) => void) {
  const { globe, context, farView, inertialView, farTarget } = props
  const { settings, selectedId } = context
  const groups: Item[][] = [[], [], []]
  const [actions, explore, view] = groups
  const action = (label: string, icon: LucideIcon, run: () => void): Item =>
    ({ label, icon, run: () => { close(); run() } })
  const fly = (target: FarTarget | null) => {
    if (target) { props.onFarTarget(target); props.onFindSpacecraft() }
    else props.onGoHome()
  }
  const destination = ({ name, target, note }: Destination, icon: LucideIcon): Item =>
    ({ ...action(name, icon, () => fly(target)), note })
  const browse = (label: string, icon: LucideIcon, destinations: Destination[]) => {
    if (destinations.length) explore.push({ label, icon, children: destinations.map(item => destination(item, icon)) })
  }
  let title = 'Map options'
  if (hit.kind === 'star') {
    title = REFERENCE_STARS[hit.index].name
    actions.push(action('Show details', Info, () => { props.onMarkerClick(); globe.setSelectedStar(hit.index) }))
  } else if (hit.kind === 'satellite' || hit.kind === 'far') {
    const far = hit.kind === 'far' ? hit.target : null
    const id = hit.kind === 'satellite' ? hit.id : selectedId
    title = hit.kind === 'far' ? hit.name : context.satelliteName(id)
    const select = () => far ? props.onFarTarget(far) : context.selectSatellite(id)
    if (far) actions.push(action(sameTarget(far, farTarget) ? 'Find selected' : 'Focus here', Crosshair, () => fly(far)))
    else if (id === selectedId && props.hasPosition) actions.push(action('Find selected', Crosshair, props.onFindSatellite))
    actions.push(action('Show details', Info, () => { select(); props.onMarkerClick() }),
      action('Images', Images, () => { select(); context.openImages(id, far) }))
    // Everything with a star in the catalogue; planets and moons aren't listed there.
    const favoriteId = far ? context.farRows.find(row => sameTarget(row.far.target, far))?.id : id
    if (favoriteId !== undefined) {
      actions.push({ label: 'Favourite', icon: Star, checked: context.favoriteIds.includes(favoriteId), run: () => context.toggleFavorite(favoriteId) })
    }
    if (!far) {
      if (!props.reducedMotion) explore.push(action(id === selectedId && props.follow ? 'Stop following' : 'Follow', Focus, () => {
        select()
        props.onFollow(id !== selectedId || !props.follow)
      }))
      if (id === selectedId && props.orbitReady) explore.push(action('Fit orbit', Orbit, props.onFitOrbit))
    } else if (far.kind === 'planet') {
      const { parent, moons, orbiters, sites, related } = exploreBody(far.planet, context.farRows)
      if (parent) explore.push(action('Go to ' + bodyInSentence(parent), Earth, () => fly(body(parent).target)))
      if (far.planet === 'sun') {
        browse('Planets', Earth, planets.filter(item => item.name !== title))
        browse('Dwarf planets', Earth, dwarfPlanets)
      }
      browse(parent ? 'Other moons' : 'Moons', Moon, moons)
      browse('Orbiters', Orbit, orbiters)
      browse('Landing sites', MapPin, sites)
      browse('Related missions', Rocket, related)
    } else {
      const hosts = exploreCraft(far, context.farRows)
      if (hosts.length === 1) explore.push(action('Go to ' + (hosts[0].target?.kind === 'planet' ? bodyInSentence(hosts[0].target.planet) : hosts[0].name), Earth, () => fly(hosts[0].target)))
      else browse('Related bodies', Earth, hosts)
    }
    actions.push({ label: 'Copy share link', icon: Link2, run: async () => {
      const url = new URL(window.location.pathname, window.location.origin)
      setSatelliteLinkParams(url, id, context.dataSource, far)
      try {
        await navigator.clipboard.writeText(url.href)
        setFeedback('Link copied')
      } catch {
        setFeedback('Copy failed · retry')
      }
    } })
  } else {
    if (hit.earth) title = 'Earth'
    if (farTarget) actions.push(action('Find selected', Crosshair, props.onFindSpacecraft))
    if (farView) actions.push(action('Go to Earth', Earth, props.onGoHome))
    else {
      if (props.hasPosition) actions.push(action('Find selected', Crosshair, props.onFindSatellite))
      actions.push(action('Reset view', Home, () => {
        props.onFollow(false)
        globe.viewerRef.current?.camera.setView({ destination: homeView() })
      }))
      actions.push(action(props.use2D ? 'Switch to 3D' : 'Switch to 2D', Layers, () => props.onUse2D(!props.use2D)))
      explore.push(action('Go to the Moon', Moon, () => fly(body('moon').target)))
    }
    browse('Sun and planets', Earth, planets)
    browse('Dwarf planets', Earth, dwarfPlanets)
    browse('View presets', Navigation, [
      { name: 'Inner planets', target: { kind: 'preset', preset: 'inner' } },
      { name: 'Outer planets', target: { kind: 'preset', preset: 'outer' } },
      { name: 'Heliosphere', target: { kind: 'preset', preset: 'heliosphere' } },
      { name: 'L1 and L2', target: { kind: 'point', point: 'both' } },
    ])
  }

  const layers: Item[] = []
  const toggle = (label: string, icon: LucideIcon, checked: boolean, set: (value: boolean) => void) =>
    layers.push({ label, icon, checked, run: () => set(!checked) })
  if (inertialView) {
    toggle('Planet orbits', Orbit, settings.showPlanetOrbits, settings.setShowPlanetOrbits)
    toggle('Dwarf planets', Earth, settings.showDwarfPlanets, settings.setShowDwarfPlanets)
  }
  else if (farView) toggle('Halo orbits', Orbit, settings.showHalos, settings.setShowHalos)
  else {
    toggle('Ground track', Route, props.showGroundTrack, props.onShowGroundTrack)
    toggle('Country labels', Earth, settings.showCountryLabels, settings.setShowCountryLabels)
    toggle('Satellite basemap', Images, settings.showSatelliteImagery, settings.setShowSatelliteImagery)
  }
  toggle('Catalogue as dots', Satellite, settings.showCatalogueDots, settings.setShowCatalogueDots)
  if (!props.use2D) {
    toggle('Stars', Sparkles, settings.showStars, settings.setShowStars)
    toggle('Star names', Star, settings.showStars && settings.showStarNames, value => {
      settings.setShowStars(true)
      settings.setShowStarNames(value)
    })
  }
  view.push({ label: 'Display options', icon: Layers, children: layers })
  return { groups: groups.filter(group => group.length), title }
}

export function MapContextMenu(props: MapOverlayProps) {
  const { globe } = props
  const [section, setSection] = useState('')
  const returnTo = useRef('')
  const [menu, setMenu] = useState<{ point: Cartesian2; hit: Target } | null>(null)
  const [feedback, setFeedback] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const dismiss = () => setMenu(null)
  useMapPress(globe, (point, marker) => {
    const hit = pick(props, point, marker)
    return () => { returnTo.current = ''; setSection(''); setFeedback(''); setMenu({ point, hit }) }
  }, dismiss)

  useLayoutEffect(() => {
    const el = panel.current
    if (!el || !menu) return
    const parent = el.parentElement!
    // The point is in canvas coordinates; the menu is placed in the visible part of the map.
    const x = menu.point.x
    const scene = globe.viewerRef.current?.scene
    const y = menu.point.y - (scene ? visibleTop(scene) : 0)
    const place = (at: number, size: number, limit: number) =>
      Math.max(6, Math.min(limit - size - 6, at + size + 14 <= limit ? at + 8 : at - size - 8))
    if (!section) {
      el.style.left = place(x, el.offsetWidth, parent.clientWidth) + 'px'
      el.style.top = place(y, el.offsetHeight, parent.clientHeight) + 'px'
    } else {
      el.style.top = Math.max(6, Math.min(el.offsetTop, parent.clientHeight - el.offsetHeight - 6)) + 'px'
    }
    el.scrollTop = 0
    const buttons = Array.from(el.querySelectorAll('button'))
    const focus = section ? buttons[1] : buttons.find(item => item.dataset.label === returnTo.current) ?? buttons[0]
    focus?.focus({ preventScroll: true })
    if (focus && focus.offsetTop + focus.offsetHeight > el.clientHeight) el.scrollTop = focus.offsetTop
  }, [menu, section, globe.viewerRef])

  useEffect(() => {
    if (!menu) return
    const outside = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) setMenu(null)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
    }
  }, [menu])

  if (!menu) return null
  const { hit } = menu
  const close = () => {
    dismiss()
    globe.globeEl.current?.focus({ preventScroll: true })
  }
  const { title, groups } = menuItems(props, hit, close, setFeedback)
  const submenu = groups.flat().find(item => item.label === section)?.children
  const back = () => { returnTo.current = section; setSection('') }
  const visible = submenu ? [submenu] : groups

  return <div ref={panel} className="map-context" role="menu" aria-label={section || title}
    onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      if (event.key === 'Escape' || (submenu && event.key === 'ArrowLeft')) {
        event.preventDefault()
        event.stopPropagation()
        if (submenu) back()
        else close()
        return
      }
      if (event.key === 'Tab') { dismiss(); return }
      const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (event.key === 'ArrowRight' && buttons[i]?.hasAttribute('aria-haspopup')) buttons[i].click()
      const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[event.key]
      if (next === undefined) return
      event.preventDefault()
      buttons[(next + buttons.length) % buttons.length].focus()
    }}>
    {submenu ? <button type="button" tabIndex={-1} role="menuitem" onClick={back} className="context-back">
      <ArrowLeft size={16} aria-hidden/><span>Back</span><strong aria-hidden>{section}</strong>
    </button> : <strong>{title}</strong>}
    {visible.map((items, group) => <div role="group" key={group}>
      {items.map(({ label, icon: Icon, checked, run, children, note }) =>
        <button key={label} type="button" tabIndex={-1} data-label={label}
          onClick={children ? () => setSection(label) : run} aria-haspopup={children ? 'menu' : undefined}
          role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={checked}>
          <Icon size={16} aria-hidden/>
          <span>{Icon === Link2 && feedback ? feedback : label}{note && <small>{note}</small>}</span>
          {children && <ChevronRight size={16} aria-hidden/>}
          {checked && <Check size={16} aria-hidden/>}
        </button>)}
    </div>)}
  </div>
}
