import { useLayoutEffect, type RefObject } from 'react'

/** Narrows a wrapping row to its longest line; CSS alone leaves a wrapped box as wide as the space it had. */
export function useSnugWidth(ref: RefObject<HTMLElement>) {
  useLayoutEffect(() => {
    const box = ref.current
    if (!box?.parentElement) return
    const fit = () => {
      box.style.width = ''
      const right = Math.max(0, ...[...box.children].map((child) => child.getBoundingClientRect().right))
      const style = getComputedStyle(box)
      const width = right - box.getBoundingClientRect().left + parseFloat(style.paddingRight) + parseFloat(style.borderRightWidth)
      // Hidden, as behind the phone's legend button, it measures nothing; it is measured again once it shows.
      if (right > 0) box.style.width = `${Math.ceil(width)}px`
    }
    fit()
    const resized = new ResizeObserver(fit)
    // Its neighbours decide how much room there is, and some (the coordinates, the scale) come and go.
    const watchRoom = () => {
      resized.disconnect()
      resized.observe(box.parentElement!)
      for (const neighbour of box.parentElement!.children) if (neighbour !== box) resized.observe(neighbour)
    }
    watchRoom()
    const changed = new MutationObserver(() => { watchRoom(); fit() })
    changed.observe(box, { childList: true })
    changed.observe(box.parentElement, { childList: true })
    void document.fonts?.ready.then(fit)
    return () => {
      resized.disconnect()
      changed.disconnect()
    }
  }, [ref])
}
