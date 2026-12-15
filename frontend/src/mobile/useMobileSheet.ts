import { useCallback, useState, type PointerEvent } from 'react'

export type SheetPanel = 'catalogue' | 'details'
export type SheetSize = 'peek' | 'half' | 'full'

const sizes: SheetSize[] = ['peek', 'half', 'full']
/** Height of the always-visible bar at the top of the sheet (keep in step with --sheet-bar in mobile.css). */
export const SHEET_BAR_PX = 58
/** Share of the workspace that the half-height sheet covers (keep in step with mobile.css). */
const HALF_SHARE = 0.52
const DRAG_START_PX = 8
const SNAP_PX = 40

/**
 * The phone bottom sheet: which panel it shows and how tall it is.
 * `mobilePanel` is null while the sheet is at peek height, so callers can keep treating it as "the open panel".
 */
export function useMobileSheet() {
  const [panel, setPanel] = useState<SheetPanel>('catalogue')
  const [size, setSize] = useState<SheetSize>('peek')
  const [dragHeight, setDragHeight] = useState<number | null>(null)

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
  }, [panel, size])

  const heightFor = (target: SheetSize, workspace: number) =>
    target === 'peek' ? SHEET_BAR_PX : target === 'half' ? workspace * HALF_SHARE : workspace

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const workspace = event.currentTarget.parentElement?.clientHeight ?? window.innerHeight
    const startY = event.clientY
    const startHeight = heightFor(size, workspace)
    const startSize = size
    let active = false
    const clamp = (y: number) => Math.max(SHEET_BAR_PX, Math.min(workspace, startHeight - (y - startY)))
    // Listen on the window rather than capturing the pointer, so a plain tap still reaches the bar's buttons.
    const move = (moveEvent: globalThis.PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return
      if (!active && Math.abs(moveEvent.clientY - startY) < DRAG_START_PX) return
      active = true
      setDragHeight(clamp(moveEvent.clientY))
    }
    const stop = (upEvent: globalThis.PointerEvent) => {
      if (upEvent.pointerId !== event.pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      if (!active) return
      setDragHeight(null)
      if (upEvent.type === 'pointercancel') return
      // Swallow the click that follows a drag so it doesn't also toggle a tab.
      const swallow = (clickEvent: MouseEvent) => clickEvent.stopPropagation()
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, true), 0)
      const dy = upEvent.clientY - startY
      if (Math.abs(dy) < SNAP_PX) return
      const height = clamp(upEvent.clientY)
      const index = sizes.indexOf(startSize)
      // Snap to the closest height in the drag direction, at least one step from where the drag began.
      const candidates = dy < 0 ? sizes.slice(index + 1) : sizes.slice(0, index).reverse()
      if (candidates.length === 0) return
      setSize(candidates.reduce((best, candidate) =>
        Math.abs(heightFor(candidate, workspace) - height) < Math.abs(heightFor(best, workspace) - height) ? candidate : best))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  return {
    panel, size, mobilePanel, setMobilePanel, setSize, dragHeight,
    dragHandlers: { onPointerDown },
  }
}

export type MobileSheet = ReturnType<typeof useMobileSheet>
