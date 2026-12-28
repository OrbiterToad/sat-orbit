import { useEffect, type RefObject } from 'react'

/** Keeps --visible-height on a window with a text field: the on-screen keyboard covers the page without
 * resizing it, so the window is told how much height is really visible. */
export function useVisibleHeight(element: RefObject<HTMLElement>) {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () =>
      element.current?.style.setProperty('--visible-height', `${Math.round(viewport.height * viewport.scale)}px`)
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [element])
}
