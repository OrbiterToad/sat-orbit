import { useEffect, useRef, useState } from 'react'

/** Tells screen readers when a newly picked object is ready. Silent for the object the page opens with. */
export function PickAnnouncer({ pick, name, ready }: { pick: string; name: string; ready: boolean }) {
  const announced = useRef(pick)
  const [text, setText] = useState('')
  useEffect(() => {
    if (announced.current === pick) return
    if (!ready) return setText('')
    // A pick that is already loaded waits a moment, so passing through several objects only names the last.
    const id = window.setTimeout(() => {
      announced.current = pick
      setText(`${name} selected`)
    }, 300)
    return () => window.clearTimeout(id)
  }, [pick, name, ready])
  return <p className="sr-only" role="status">{text}</p>
}
