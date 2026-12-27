import { useEffect, useLayoutEffect, useRef } from 'react'

/** Where focus goes when the focused control disappears, nearest first: a control inside the area, or the area itself. */
const areas = [
  { area: '.station-form, .observer-card', control: '.station-add' },
  { area: '.satellite-list', control: '[tabindex="0"]' },
  { area: '.right-panel > [role=tabpanel]' },
  { area: '.map-toolbar', control: 'button' },
  { area: '.workspace', control: '#orbit-map' },
]

/** Areas that disappear themselves (the station form) hand focus to a control of the area around them. */
function fallbacks(element: Element) {
  return areas.flatMap(({ area, control }) => {
    const found = element.closest(area)
    return found ? [{ found, around: found.parentElement, control }] : []
  })
}

/**
 * Some buttons remove themselves: "Back to…", Earth, Save station, a craft in a panel's list. The browser then drops
 * focus to the top of the page, so keyboard users have to start over. This moves it to the nearest remaining place.
 */
export function useKeepFocus() {
  const last = useRef<{ element: Element; places: ReturnType<typeof fallbacks> } | null>(null)

  useEffect(() => {
    const focused = (event: FocusEvent) => {
      const element = event.target as Element
      last.current = { element, places: fallbacks(element) }
    }
    const left = () => {
      const { current } = last
      // Leaving a control that stays on the page (a click on empty space) is not a loss.
      queueMicrotask(() => { if (last.current === current && current?.element.isConnected) last.current = null })
    }
    document.addEventListener('focusin', focused)
    document.addEventListener('focusout', left)
    return () => {
      document.removeEventListener('focusin', focused)
      document.removeEventListener('focusout', left)
    }
  }, [])

  // After every render, because any of them may have removed the focused control.
  useLayoutEffect(() => {
    if (!last.current || last.current.element.isConnected || document.activeElement !== document.body) return
    const { places } = last.current
    last.current = null
    for (const { found, around, control } of places) {
      const scope = found.isConnected ? found : around
      const candidates = control ? [...scope?.querySelectorAll<HTMLElement>(control) ?? []] : [found as HTMLElement]
      for (const candidate of candidates) {
        // Hidden or disabled controls don't take focus.
        candidate.focus({ preventScroll: true })
        if (document.activeElement === candidate) return
      }
    }
  })
}
