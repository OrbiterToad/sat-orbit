import { useId, useRef, useState } from 'react'
import { CalendarClock, X } from 'lucide-react'
import { useCloseOutside } from './closeOutside'

const localClock = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23', timeZoneName: 'short', calendar: 'gregory', numberingSystem: 'latn',
})

export function formatLocalTime(time: Date) {
  const { year, month, day, hour, minute, second, timeZoneName } = Object.fromEntries(
    localClock.formatToParts(time).map(({ type, value }) => [type, value]),
  )
  return { stamp: `${year.padStart(4, '0')}-${month}-${day} ${hour}:${minute}:${second}`, zone: timeZoneName }
}

/** A date and time typed in the visitor's own time zone, like every other time the app shows first. */
function parseLocalInput(input: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(input.trim())
  if (!match) return null
  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part ?? 0))
  const parsed = new Date(year, month - 1, day, hour, minute, second)
  parsed.setFullYear(year)
  // Rejects impossible dates (31 Feb) and clock times skipped by a daylight-saving change.
  const same = parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day &&
    parsed.getHours() === hour && parsed.getMinutes() === minute
  return Number.isFinite(parsed.getTime()) && same ? parsed : null
}

type PickerProps = {
  currentTime: () => Date
  onJump: (time: Date) => void
}

export function SimulationTimePicker({ currentTime, onJump }: PickerProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const closeOutside = useCloseOutside()
  const inputId = useId()
  const [value, setValue] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const parsed = parseLocalInput(value)
  const utcStamp = parsed ? parsed.toISOString().slice(0, 19).replace('T', ' ') : null
  const zone = formatLocalTime(parsed ?? currentTime()).zone

  function open() {
    setValue(formatLocalTime(currentTime()).stamp)
    setSubmitted(false)
    dialog.current?.showModal()
    input.current?.focus()
    input.current?.select()
  }

  return <>
    <button type="button" className="time-jump" onClick={open} aria-haspopup="dialog">
      <CalendarClock size={16} aria-hidden="true"/> Jump to time
    </button>
    <dialog ref={dialog} className="settings-modal time-dialog" aria-labelledby="time-picker-title" {...closeOutside}>
      <header>
        <h2 id="time-picker-title">Jump to time</h2>
        <form method="dialog"><button className="icon-button" aria-label="Close time picker"><X size={17} aria-hidden="true"/></button></form>
      </header>
      <form className="utc-time-form" noValidate onSubmit={(event) => {
        event.preventDefault()
        if (!parsed) {
          setSubmitted(true)
          input.current?.focus()
          return
        }
        onJump(parsed)
        dialog.current?.close()
      }}>
        <label htmlFor={inputId}>Your local time ({zone})</label>
        <input id={inputId} ref={input} type="text" value={value} placeholder="YYYY-MM-DD HH:mm:ss"
          aria-describedby="time-picker-format time-picker-utc"
          aria-invalid={submitted && !parsed} onChange={(event) => setValue(event.target.value)}/>
        <span id="time-picker-format" className="sr-only">YYYY-MM-DD HH:mm:ss. Seconds are optional.</span>
        <p id="time-picker-utc" className="time-picker-local">
          UTC {utcStamp ?? '—'}
        </p>
        {submitted && !parsed && <p className="status-message status-message-error" role="alert">Enter a valid date and time, such as 2026-07-20 21:30.</p>}
        <button type="submit" className="share-trigger">Go to time</button>
      </form>
    </dialog>
  </>
}
