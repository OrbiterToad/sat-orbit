import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'

/** The left sidebar's tabs. Phones open each as its own sheet panel. */
export type LeftTab = 'catalogue' | 'settings'
export type SheetPanel = LeftTab | 'details'
export type SheetSize = 'peek' | 'half' | 'full'

const sizes: SheetSize[] = ['peek', 'half', 'full']
/** Height of the always-visible bar at the top of the sheet (keep in step with --sheet-bar in mobile.css). */
export const SHEET_BAR_PX = 58
/** Share of the workspace that the half-height sheet covers (keep in step with mobile.css). */
const HALF_SHARE = 0.52
const DRAG_START_PX = 8
/** Touch moves on the panel itself must be claimed before the browser starts scrolling, so this is smaller. */
const PULL_START_PX = 3
const SNAP_PX = 40
/** Finger speed at release (px/ms) that counts as a flick. */
const FLICK_SPEED = 0.45
/** Only movement this recent (ms) counts towards the release speed. */
const FLICK_WINDOW_MS = 100

const heightFor = (target: SheetSize, workspace: number) =>
  target === 'peek' ? SHEET_BAR_PX : target === 'half' ? workspace * HALF_SHARE : workspace

/** Where the sheet settles after a drag. Heights in px; `speed` is positive when the sheet is growing. */
function settle(start: SheetSize, startHeight: number, height: number, speed: number, workspace: number): SheetSize {
  if (speed > FLICK_SPEED) return sizes.find((size) => heightFor(size, workspace) > height) ?? 'full'
  if (speed < -FLICK_SPEED) return [...sizes].reverse().find((size) => heightFor(size, workspace) < height) ?? 'peek'
  const moved = height - startHeight
  if (Math.abs(moved) < SNAP_PX) return start
  // Snap to the closest height in the drag direction, at least one step from where the drag began.
  const index = sizes.indexOf(start)
  const candidates = moved > 0 ? sizes.slice(index + 1) : sizes.slice(0, index).reverse()
  if (candidates.length === 0) return start
  return candidates.reduce((best, candidate) =>
    Math.abs(heightFor(candidate, workspace) - height) < Math.abs(heightFor(best, workspace) - height) ? candidate : best)
}

/** Whether a touch on the panel may move the sheet: controls that use the drag themselves keep it. */
const ownsTouch = (target: Element) =>
  target.closest('input, select, textarea, canvas, dialog, [role=dialog], [role=slider]') !== null

/** The scrolling areas between a touched element and its panel. */
function scrollersWithin(target: Element, panel: Element) {
  const scrollers: Element[] = []
  for (let element: Element | null = target; element && element !== panel; element = element.parentElement) {
    if (element.scrollHeight > element.clientHeight && /auto|scroll/.test(getComputedStyle(element).overflowY)) scrollers.push(element)
  }
  return scrollers
}

/**
 * The phone bottom sheet: which panel it shows and how tall it is.
 * `mobilePanel` is null while the sheet is at peek height, so callers can keep treating it as "the open panel".
 */
export function useMobileSheet() {
  const [panel, setPanelState] = useState<SheetPanel>('catalogue')
  const [leftTab, setLeftTabState] = useState<LeftTab>('catalogue')
  const [size, setSize] = useState<SheetSize>('peek')
  const [dragging, setDragging] = useState(false)
  /** Counts finished drags. A quick flick can start and end before React renders, when `dragging` never appears to change. */
  const [release, setRelease] = useState(0)
  const currentDrag = useRef<object | null>(null)
  const workspaceRef = useRef<HTMLElement>(null)

  const setPanel = useCallback((next: SheetPanel) => {
    setPanelState(next)
    if (next !== 'details') setLeftTabState(next)
  }, [])
  /** Switches the left sidebar's tab without opening the sheet. */
  const setLeftTab = useCallback((next: LeftTab) => {
    setLeftTabState(next)
    setPanelState((current) => current === 'details' ? current : next)
  }, [])

  const mobilePanel = size === 'peek' ? null : panel

  /** Same contract as the old two-button panel switch: null drops to peek, a panel opens it at half height (or keeps full). */
  const setMobilePanel = useCallback((next: SheetPanel | null | ((current: SheetPanel | null) => SheetPanel | null)) => {
    const resolved = typeof next === 'function' ? next(size === 'peek' ? null : panel) : next
    if (resolved === null) {
      setSize('peek')
      return
    }
    setPanel(resolved)
    setSize((current) => current === 'peek' ? 'half' : current)
  }, [panel, size, setPanel])

  /**
   * Starts moving the sheet with a finger. The height goes straight into the CSS variable, so following
   * the finger doesn't re-render the app. The sheet follows from `startY`; the touch itself began at `touchY`,
   * which counts towards the speed because a quick flick can be over in a move or two.
   */
  const beginDrag = useCallback((touchY: number, touchTime: number, startY: number, nextPanel: SheetPanel | null) => {
    const workspace = workspaceRef.current
    if (!workspace) return null
    const box = workspace.getBoundingClientRect()
    // Measured rather than taken from `size`, so a sheet caught mid-animation doesn't jump.
    const bar = workspace.querySelector('.sheet-bar')
    const startHeight = bar ? box.bottom - bar.getBoundingClientRect().top : heightFor(size, box.height)
    let height = startHeight
    let samples = [{ y: touchY, time: touchTime }]
    if (nextPanel) setPanel(nextPanel)
    setDragging(true)
    // Only the latest drag moves the sheet, so a second finger can't leave a height behind after the first lets go.
    const drag = {}
    currentDrag.current = drag
    const move = (y: number, time: number) => {
      if (currentDrag.current !== drag) return
      height = Math.max(SHEET_BAR_PX, Math.min(box.height, startHeight - (y - startY)))
      samples = [...samples.filter((sample) => time - sample.time < FLICK_WINDOW_MS), { y, time }]
      workspace.style.setProperty('--sheet-h', `${height}px`)
    }
    const end = (time: number, cancelled: boolean) => {
      if (currentDrag.current !== drag) return
      currentDrag.current = null
      setDragging(false)
      setRelease((count) => count + 1)
      if (cancelled) return
      const recent = samples.filter((sample) => time - sample.time < FLICK_WINDOW_MS)
      const first = recent[0], last = recent[recent.length - 1]
      const speed = first && last.time > first.time ? (first.y - last.y) / (last.time - first.time) : 0
      setSize(settle(size, startHeight, height, speed, box.height))
    }
    return { move, end }
  }, [size, setPanel])

  // Hand the height back to the stylesheet in the same frame as the new size, so the sheet glides from the finger to its stop.
  useLayoutEffect(() => {
    if (dragging) return
    workspaceRef.current?.style.removeProperty('--sheet-h')
  }, [dragging, release])

  // The globe is drawn at one height, from the top of the workspace to the bottom of the app, whatever the sheet
  // and the timeline below it cover. Moving the sheet then only slides the globe and never resizes it.
  useLayoutEffect(() => {
    const workspace = workspaceRef.current
    const shell = workspace?.parentElement
    if (!workspace || !shell) return
    const measure = () => {
      const height = Math.round(shell.getBoundingClientRect().bottom - workspace.getBoundingClientRect().top)
      workspace.style.setProperty('--globe-h', `${height}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(shell)
    observer.observe(workspace)
    return () => observer.disconnect()
  }, [])

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if ((event.pointerType === 'mouse' && event.button !== 0) || !event.isPrimary) return
    const startY = event.clientY
    // A closed sheet opens on whichever half of the bar was grabbed.
    const target = event.target as Element
    const grabbed = size !== 'peek' ? null
      : target.closest('.sheet-catalogue') ? 'catalogue' : target.closest('.sheet-settings') ? 'settings' : target.closest('.sheet-summary') ? 'details' : null
    let drag: ReturnType<typeof beginDrag> = null
    // Listen on the window rather than capturing the pointer, so a plain tap still reaches the bar's buttons.
    const move = (moveEvent: globalThis.PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return
      if (!drag) {
        const dy = moveEvent.clientY - startY
        if (Math.abs(dy) < DRAG_START_PX) return
        // Leave out the threshold, so the sheet doesn't skip it when the drag begins.
        drag = beginDrag(startY, event.timeStamp, startY + Math.sign(dy) * DRAG_START_PX, grabbed)
      }
      drag?.move(moveEvent.clientY, moveEvent.timeStamp)
    }
    const stop = (upEvent: globalThis.PointerEvent) => {
      if (upEvent.pointerId !== event.pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      if (!drag) return
      drag.end(upEvent.timeStamp, upEvent.type === 'pointercancel')
      if (upEvent.type === 'pointercancel') return
      // Swallow the click that follows a drag so it doesn't also toggle a tab.
      const swallow = (clickEvent: MouseEvent) => clickEvent.stopPropagation()
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, true), 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  // Pulling down on an open panel lowers the sheet once its content is at the top; parts that don't scroll drag it both ways.
  // Native listeners, because React's touchmove is passive and couldn't stop the browser scrolling instead.
  const beginDragRef = useRef(beginDrag)
  useLayoutEffect(() => { beginDragRef.current = beginDrag }, [beginDrag])
  useEffect(() => {
    const workspace = workspaceRef.current
    if (!workspace) return
    let touch: { id: number; x: number; y: number; time: number; scrollers: Element[] } | null = null
    let drag: ReturnType<typeof beginDrag> = null
    const finish = (time: number, cancelled: boolean) => {
      drag?.end(time, cancelled)
      drag = null
      touch = null
    }
    const start = (event: TouchEvent) => {
      if (event.touches.length > 1) return finish(event.timeStamp, true)
      const target = event.target as Element
      const panelElement = target.closest('.sidebar')
      if (!panelElement || ownsTouch(target) || !window.matchMedia('(max-width: 879px)').matches) return
      const { identifier, clientX, clientY } = event.touches[0]
      touch = { id: identifier, x: clientX, y: clientY, time: event.timeStamp, scrollers: scrollersWithin(target, panelElement) }
    }
    const move = (event: TouchEvent) => {
      const point = touch && [...event.touches].find((item) => item.identifier === touch?.id)
      if (!touch || !point) return
      if (!drag) {
        const dx = point.clientX - touch.x, dy = point.clientY - touch.y
        if (Math.hypot(dx, dy) < PULL_START_PX) return
        const free = touch.scrollers.length === 0 || (dy > 0 && touch.scrollers.every((element) => element.scrollTop <= 0))
        if (!event.cancelable || !free || Math.abs(dx) > Math.abs(dy)) {
          touch = null
          return
        }
        drag = beginDragRef.current(touch.y, touch.time, touch.y, null)
      }
      event.preventDefault()
      drag?.move(point.clientY, event.timeStamp)
    }
    const end = (event: TouchEvent) => finish(event.timeStamp, false)
    const cancel = (event: TouchEvent) => finish(event.timeStamp, true)
    workspace.addEventListener('touchstart', start, { passive: true })
    workspace.addEventListener('touchmove', move, { passive: false })
    workspace.addEventListener('touchend', end)
    workspace.addEventListener('touchcancel', cancel)
    return () => {
      workspace.removeEventListener('touchstart', start)
      workspace.removeEventListener('touchmove', move)
      workspace.removeEventListener('touchend', end)
      workspace.removeEventListener('touchcancel', cancel)
    }
  }, [])

  return {
    panel, leftTab, setLeftTab, size, mobilePanel, setMobilePanel, setSize, dragging, workspaceRef,
    dragHandlers: { onPointerDown },
  }
}

export type MobileSheet = ReturnType<typeof useMobileSheet>
