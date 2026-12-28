import { useId, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { MessageSquare, X } from 'lucide-react'
import { API } from '../api'
import { useCloseOutside } from '../closeOutside'
import { useVisibleHeight } from '../mobile/useVisibleHeight'
import './feedback.css'

const kinds = [
  { id: 'bug', label: 'Bug', placeholder: 'What went wrong, and what were you doing?' },
  { id: 'feature', label: 'Feature request', placeholder: 'What should the site be able to do?' },
  { id: 'other', label: 'Feedback', placeholder: 'What do you like, or what could be better?' },
] as const
type Kind = typeof kinds[number]['id']

// The free server can take most of a minute to wake up.
const SEND_TIMEOUT_MS = 75_000

/** Where to write instead when sending fails; needs a GitHub account. */
function gitHubLink(message: string) {
  const url = new URL('https://github.com/OrbiterToad/sat-orbit/issues/new')
  url.searchParams.set('body', message.slice(0, 1500))
  return url.href
}

/** The top bar's Feedback button and its window: pick a kind, write, send. The backend turns it into a GitHub issue. */
export function FeedbackButton() {
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const closeOutside = useCloseOutside()
  useVisibleHeight(dialog)
  const id = useId()
  const [kind, setKind] = useState<Kind>('bug')
  const [message, setMessage] = useState('')
  const [state, setState] = useState<'writing' | 'sending' | 'failed' | 'sent'>('writing')
  const [issueUrl, setIssueUrl] = useState('')

  const open = () => {
    // An unsent message is still there when the window opens again.
    if (state === 'sent') flushSync(() => setState('writing'))
    dialog.current?.showModal()
    field.current?.focus()
  }

  const send = async (event: FormEvent) => {
    event.preventDefault()
    if (state === 'sending' || message.trim().length < 3) return
    setState('sending')
    try {
      const response = await fetch(`${API}/feedback`, {
        method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, message, view: window.location.search.slice(0, 500), screen: `${window.innerWidth}x${window.innerHeight}` }),
      })
      if (!response.ok) throw new Error(String(response.status))
      setIssueUrl((await response.json() as { url: string }).url)
      setMessage('')
      setState('sent')
    } catch {
      setState('failed')
    }
  }

  return <>
    <button type="button" className="icon-button feedback-button" aria-haspopup="dialog" onClick={open}>
      <MessageSquare size={16} aria-hidden="true"/><span>Feedback</span>
    </button>
    <dialog ref={dialog} className="settings-modal feedback-dialog" aria-labelledby={`${id}-title`} {...closeOutside}>
      <header>
        <h2 id={`${id}-title`}>Feedback</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => dialog.current?.close()}><X size={17} aria-hidden="true"/></button>
      </header>
      {state === 'sent' ? <div className="feedback-sent" role="status">
        <p>Thank you, your message was sent. <a href={issueUrl} target="_blank" rel="noreferrer">See it on GitHub</a></p>
        <button type="button" className="filter" autoFocus onClick={() => dialog.current?.close()}>Close</button>
      </div> : <form onSubmit={send}>
        <fieldset className="feedback-kinds" disabled={state === 'sending'}>
          <legend className="sr-only">Kind of message</legend>
          {kinds.map((item) => <label key={item.id}>
            <input type="radio" name={`${id}-kind`} value={item.id} checked={kind === item.id} onChange={() => setKind(item.id)}/>
            <span>{item.label}</span>
          </label>)}
        </fieldset>
        <textarea ref={field} aria-label="Your message" aria-describedby={`${id}-note`} rows={5} maxLength={4000} required minLength={3}
          placeholder={kinds.find((item) => item.id === kind)?.placeholder} value={message} readOnly={state === 'sending'}
          onChange={(event) => setMessage(event.target.value)}/>
        <p id={`${id}-note`} className="feedback-note">Your message is posted publicly on GitHub with the page you’re on, your browser and window size. Leave out personal details.</p>
        <p className="feedback-error" role="alert">{state === 'failed' && <>That didn’t send. Try again, or <a href={gitHubLink(message)} target="_blank" rel="noreferrer">write it on GitHub</a>.</>}</p>
        <button type="submit" className="feedback-send" disabled={state === 'sending' || message.trim().length < 3}>{state === 'sending' ? 'Sending…' : 'Send'}</button>
      </form>}
    </dialog>
  </>
}
