import { useRef, type MouseEvent, type PointerEvent } from 'react'

/** Whether a press landed beside the window rather than in it. A window's own padding counts as inside. */
function isOutside(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const box = event.currentTarget.getBoundingClientRect()
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

/** Props for a `<dialog>` that closes on a click outside it, but not when dragging out of it to select text. */
export function useCloseOutside() {
  const pressedOutside = useRef(false)
  return {
    onPointerDown: (event: PointerEvent<HTMLDialogElement>) => { pressedOutside.current = isOutside(event) },
    onClick: (event: MouseEvent<HTMLDialogElement>) => { if (pressedOutside.current && isOutside(event)) event.currentTarget.close() },
  }
}
