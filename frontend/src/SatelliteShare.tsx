import { LocalTime } from './LocalTime'
import { useRef, useState } from 'react'
import { Copy, Link2, X } from 'lucide-react'
import type { DataSource } from './preferences'
import type { FarTarget } from './lagrange'
import { PLANET_BODIES } from './far/planetBodies'
import { siteById } from './far/surfaceSites'
import { countUse } from './usage/usageCounts'

const presets = ['inner', 'outer', 'heliosphere'] as const
const points = ['L1', 'L2', 'both'] as const

/** `far` link parameter: `lagrange:<Horizons id>`, `deep:<Horizons id>`, `point:L1|L2|both`, `preset:inner|outer|heliosphere`, `planet:<name>` or `site:<site id>`. */
export function formatFarParam(target: FarTarget): string {
  switch (target.kind) {
    case 'spacecraft': return `lagrange:${target.id}`
    case 'deep': return `deep:${target.id}`
    case 'point': return `point:${target.point}`
    case 'preset': return `preset:${target.preset}`
    case 'planet': return `planet:${target.planet}`
    case 'site': return `site:${target.site}`
  }
}

export function parseFarParam(value: string | null): FarTarget | null {
  const site = value?.match(/^site:([a-z0-9-]{3,60})$/)
  if (site) return siteById(site[1]) ? { kind: 'site', site: site[1] } : null
  const match = value?.match(/^(lagrange|deep|point|preset|planet):(-?\d{1,9}|[A-Za-z0-9]{2,12})$/)
  if (!match) return null
  const [, kind, raw] = match
  if (kind === 'lagrange' || kind === 'deep') {
    if (!/^-?\d+$/.test(raw)) return null
    return kind === 'deep' ? { kind: 'deep', id: Number(raw) } : { kind: 'spacecraft', id: Number(raw) }
  }
  if (kind === 'planet') return raw in PLANET_BODIES ? { kind: 'planet', planet: raw } : null
  if (kind === 'point') return (points as readonly string[]).includes(raw) ? { kind: 'point', point: raw as typeof points[number] } : null
  return (presets as readonly string[]).includes(raw) ? { kind: 'preset', preset: raw as typeof presets[number] } : null
}

export function readSatelliteLink() {
  const params = new URLSearchParams(window.location.search)
  const rawId = params.get('sat')
  const far = parseFarParam(params.get('far'))
  const id = rawId && /^[1-9]\d{0,5}$/.test(rawId) ? Number(rawId) : undefined
  // A link names either an Earth satellite (`sat`) or something beyond Earth orbit (`far`). Older links may carry both.
  if (id === undefined && !far) return null

  const at = params.get('at')
  const time = at ? new Date(at) : null
  const source = params.get('source')

  return {
    id,
    time: time && Number.isFinite(time.getTime()) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(at ?? '') ? time : null,
    source: (source === 'sample' || source === 'celestrak' ? source : 'auto') as DataSource,
    far,
  }
}

/** Only the current selection goes in the link: `sat` for an Earth satellite, or `far` for an L-orbit, deep-space or planet view. */
export function setSatelliteLinkParams(url: URL, satelliteId: number, source: DataSource, at: string | null, far: FarTarget | null = null) {
  if (far) {
    url.searchParams.delete('sat')
    url.searchParams.set('far', formatFarParam(far))
  } else {
    url.searchParams.set('sat', String(satelliteId))
    url.searchParams.delete('far')
  }
  if (source === 'auto') url.searchParams.delete('source')
  else url.searchParams.set('source', source)
  if (at === null) url.searchParams.delete('at')
  else url.searchParams.set('at', at)
}

type ShareProps = {
  name: string
  satelliteId: number
  source: DataSource
  currentTime: () => Date
  /** Link to a spacecraft or view beyond Earth orbit; when set, the link leaves out `satelliteId`. */
  far?: FarTarget | null
}

export function SatelliteShare({ name, satelliteId, source, currentTime, far = null }: ShareProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const linkField = useRef<HTMLInputElement>(null)
  const [shareTime, setShareTime] = useState<Date | null>(null)
  const [includeTime, setIncludeTime] = useState(false)
  const [feedback, setFeedback] = useState('')
  const url = new URL(window.location.pathname, window.location.origin)
  setSatelliteLinkParams(url, satelliteId, source, includeTime && shareTime ? shareTime.toISOString() : null, far)

  const open = () => {
    setShareTime(currentTime())
    setIncludeTime(false)
    setFeedback('')
    dialog.current?.showModal()
    countUse('share_link')
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url.href)
      setFeedback('Link copied.')
    } catch {
      linkField.current?.focus()
      linkField.current?.select()
      setFeedback('Copy the selected link to share it.')
    }
  }

  return <>
    <button className="share-trigger" onClick={open} aria-haspopup="dialog"><Link2 size={15} aria-hidden="true"/> Share</button>
    <dialog ref={dialog} className="settings-modal share-dialog" aria-labelledby="share-satellite-title">
      <header>
        <h2 id="share-satellite-title">Share {name}</h2>
        <form method="dialog"><button className="icon-button" aria-label="Close share dialog"><X size={17} aria-hidden="true"/></button></form>
      </header>
      <label className="share-time">
        <input type="checkbox" checked={includeTime} onChange={(event) => {
          setIncludeTime(event.target.checked)
          setFeedback('')
        }}/>
        <span>Include simulation time{shareTime && <small><LocalTime value={shareTime} style="date-time"/></small>}</span>
      </label>
      <div className="share-link">
        <input ref={linkField} aria-label={far ? "Spacecraft link" : "Satellite link"} readOnly value={url.href} onFocus={(event) => event.currentTarget.select()}/>
        <button className="share-trigger" onClick={copy}><Copy size={15} aria-hidden="true"/> Copy link</button>
      </div>
      <p className="status-message" role="status">{feedback}</p>
    </dialog>
  </>
}
