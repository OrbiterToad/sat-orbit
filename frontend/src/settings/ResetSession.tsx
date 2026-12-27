import { useId, useRef } from 'react'
import { RotateCcw } from 'lucide-react'

/** Everything the site saves in the browser starts with this; other sites on the same address keep theirs. */
const keyPrefix = 'sat-orbit.'

/** Deletes everything sat-orbit has saved in this browser and opens the site like a first visit. */
function resetSession() {
  // Nothing on this page may save its state again while the fresh one loads.
  Storage.prototype.setItem = () => undefined
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    try {
      const storage = window[name]
      Object.keys(storage).filter((key) => key.startsWith(keyPrefix)).forEach((key) => storage.removeItem(key))
    } catch {
      // Storage is blocked, so nothing was saved in it.
    }
  }
  // Without the link's satellite, view and time.
  window.location.replace(window.location.origin + window.location.pathname)
}

/** The reset button at the end of the settings, with a window that asks first because it can't be undone. */
export function ResetSession() {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const text = useId()
  return <>
    <button type="button" className="filter reset-session" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <RotateCcw size={15} aria-hidden="true"/> Reset session
    </button>
    <dialog ref={dialog} className="settings-modal reset-dialog" aria-labelledby={title} aria-describedby={text} onClick={(event) => {
      // The dialog has padding, so only a click outside its box counts as outside.
      if (event.target !== event.currentTarget) return
      const box = event.currentTarget.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) event.currentTarget.close()
    }}>
      <h2 id={title}>Reset session?</h2>
      <p id={text}>This deletes your settings, favourites, recent satellites, ground stations and pass reminders from this browser, then opens the site like a first visit. It can’t be undone.</p>
      <div className="reset-actions">
        <button type="button" className="filter" autoFocus onClick={() => dialog.current?.close()}>Cancel</button>
        <button type="button" className="filter reset-confirm" onClick={resetSession}>Delete and reset</button>
      </div>
    </dialog>
  </>
}
