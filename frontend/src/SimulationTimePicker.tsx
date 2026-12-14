import { useId, useRef, useState } from 'react'
import { CalendarClock, X } from 'lucide-react'

const localClock = new Intl.DateTimeFormat(undefined, {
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

function parseUtcInput(input: string) {
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?Z?$/i.exec(input.trim())
  if (!match) return null
  const stamp = `${match[1]}T${match[2]}:${match[3] ?? '00'}`
  const parsed = new Date(`${stamp}Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 19) === stamp ? parsed : null
}

type PickerProps = {
  currentTime: () => Date
  onJump: (time: Date) => void
}

export function SimulationTimePicker({ currentTime, onJump }: PickerProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const [value, setValue] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const parsed = parseUtcInput(value)
  const localTime = parsed ? formatLocalTime(parsed) : null

  function open() {
    setValue(currentTime().toISOString().slice(0, 19).replace('T', ' '))
    setSubmitted(false)
    dialog.current?.showModal()
    input.current?.focus()
    input.current?.select()
  }

  return <>
    <button type="button" className="time-jump" onClick={open} aria-haspopup="dialog">
      <CalendarClock size={16} aria-hidden="true"/> Jump to time
    </button>
    <dialog ref={dialog} className="settings-modal time-dialog" aria-labelledby="time-picker-title">
      <header>
        <h2 id="time-picker-title">Jump to a simulation time</h2>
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
        <label htmlFor={inputId}>Simulation date and time (UTC)</label>
        <input id={inputId} ref={input} type="text" value={value} placeholder="YYYY-MM-DD HH:mm:ss"
          aria-describedby="time-picker-format time-picker-local"
          aria-invalid={submitted && !parsed} onChange={(event) => setValue(event.target.value)}/>
        <small id="time-picker-format">YYYY-MM-DD HH:mm:ss. Seconds are optional.</small>
        <p id="time-picker-local" className="time-picker-local">
          Local time {localTime ? <>{localTime.stamp} <em>{localTime.zone}</em></> : '—'}
        </p>
        {submitted && !parsed && <p className="status-message status-message-error" role="alert">Enter a valid UTC date and time.</p>}
        <button type="submit" className="share-trigger">Go to time</button>
      </form>
    </dialog>
  </>
}
