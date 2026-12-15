import { useRef } from 'react'

/**
 * The grab bar on top of a mobile bottom sheet (catalogue or details). Drag it up for full screen, down to
 * shrink back to half height or close; a tap or Enter toggles between half and full. Hidden on desktop.
 */
export function SheetHandle({ full, onFull, onClose, label }: {
  full: boolean; onFull: (full: boolean) => void; onClose: () => void; label: string
}) {
  const start = useRef<number | null>(null)
  return <button type="button" className="sheet-handle" aria-label={full ? `Shrink ${label}` : `Expand ${label} to full screen`}
    aria-expanded={full}
    onPointerDown={(event) => {
      start.current = event.clientY
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerUp={(event) => {
      const from = start.current
      start.current = null
      if (from === null) return
      const moved = event.clientY - from
      if (moved < -30) onFull(true)
      else if (moved > 30) {
        if (full) onFull(false)
        else onClose()
      } else onFull(!full)
    }}
    onPointerCancel={() => { start.current = null }}
    onKeyDown={(event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      onFull(!full)
    }}>
    <span aria-hidden="true"/>
  </button>
}
