import { formatNumber, formatDate } from './format'
import { LocalTime } from './LocalTime'
import { useEffect, useState } from 'react'
import { useRetry } from './far/useRetry'
import { SpacecraftModel } from './shape/SpacecraftModel'

/** Side-panel pieces shared by Earth satellites and spacecraft beyond Earth orbit. */

export type DiscosMetadata = {
  norad_id: number | null; name: string | null; cospar_id: string | null; object_class: string | null; mission: string | null
  mass_kg: number | null; shape: string | null
  dimensions_m: { width: number | null; height: number | null; depth: number | null; diameter: number | null; span: number | null }
  first_epoch: string | null; launch_epoch: string | null; operators: string[]; active: boolean | null
}
/** Platform and maker from GCAT, or Wikidata for the platform where GCAT has none. */
export type SpacecraftBuild = { bus: string | null; manufacturer: string | null; source?: string; bus_source?: string }
export type MetadataResponse = {
  available: boolean; fetched_at: string; source?: string; source_url?: string; cache_stale?: boolean; metadata: DiscosMetadata | null
  build?: SpacecraftBuild | null
}
type MissionSummaryResponse = { summary: string | null; source_url: string | null }


export const formatDimensions = (dimensions: DiscosMetadata['dimensions_m'] | undefined) => {
  if (!dimensions) return 'Not supplied by ESA'
  const parts = [
    dimensions.width != null ? `W ${dimensions.width} m` : null,
    dimensions.height != null ? `H ${dimensions.height} m` : null,
    dimensions.depth != null ? `D ${dimensions.depth} m` : null,
    dimensions.diameter != null ? `Ø ${dimensions.diameter} m` : null,
    dimensions.span != null ? `Span ${dimensions.span} m` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Not supplied by ESA'
}

// ESA DISCOS writes shapes in short codes, such as "Hex Cyl + 2 Pan" or "Irr".
const SHAPE_WORDS: Record<string, [string, string]> = {
  irr: ['irregular', 'irregular'], cyl: ['cylinder', 'cylinders'], hex: ['hexagonal', 'hexagonal'], oct: ['octagonal', 'octagonal'],
  pan: ['panel', 'panels'], ant: ['antenna', 'antennas'], rod: ['rod', 'rods'], dish: ['dish', 'dishes'], arm: ['arm', 'arms'],
  wheel: ['wheel', 'wheels'], box: ['box', 'boxes'], sphere: ['sphere', 'spheres'], cone: ['cone', 'cones'], poly: ['polyhedron', 'polyhedra'],
  trunc: ['truncated', 'truncated'], para: ['paraboloid', 'paraboloids'], sail: ['sail', 'sails'],
}
const shapePart = (part: string) => {
  const words = part.trim().split(/\s+/)
  const count = /^\d+$/.test(words[0]) ? Number(words.shift()) : null
  const text = words.map((word) => SHAPE_WORDS[word.toLowerCase()]?.[count && count > 1 ? 1 : 0] ?? word).join(' ')
  return count != null ? `${count} ${text}` : text
}
export function formatShape(shape: string) {
  const [body, ...attachments] = shape.split('+').map(shapePart).filter(Boolean)
  if (!body) return shape
  const lead = body.charAt(0).toUpperCase() + body.slice(1)
  if (!attachments.length) return lead
  const rest = attachments.length > 1 ? `${attachments.slice(0, -1).join(', ')} and ${attachments[attachments.length - 1]}` : attachments[0]
  return `${lead} with ${rest}`
}

/** The platform name; a trailing "?" is GCAT's own mark of doubt. */
function formatPlatform(build: SpacecraftBuild) {
  return build.bus?.endsWith('?') ? `${build.bus.slice(0, -1)} (probably)` : build.bus
}

export function StatusMessage({ message, className, error = false }: { message?: string; className?: string; error?: boolean }) {
  return <p className={['status-message', className, error && 'status-message-error'].filter(Boolean).join(' ')} role="status" aria-atomic="true">{message}</p>
}

/** ESA DISCOS card: `entry` is the metadata response, `message` what to show when there is none. */
export function DiscosCard({ entry, message, error = false, note, catalogueName }: {
  entry: MetadataResponse | null | undefined; message: string; error?: boolean; note?: React.ReactNode; catalogueName?: string | null
}) {
  const metadata = entry?.available ? entry.metadata : null
  const unavailable = 'Not supplied by ESA'
  return <section className="tle-card data-card" aria-label="Mission and spacecraft">
    {metadata && entry ? <>
      <div className="metadata-grid">
        <div><small>Mission</small><b>{metadata.mission || unavailable}</b></div>
        <div><small>Object type</small><b>{metadata.object_class || unavailable}</b></div>
        <div><small>Mass</small><b>{metadata.mass_kg != null ? `${formatNumber(metadata.mass_kg)} kg` : unavailable}</b></div>
        <div><small>Shape</small><b>{metadata.shape ? formatShape(metadata.shape) : unavailable}</b></div>
        <SpacecraftModel key={metadata.norad_id ?? metadata.name ?? ''} noradId={metadata.norad_id} bus={entry.build?.bus}
          name={metadata.name ?? catalogueName ?? 'this spacecraft'}/>
        {entry.build?.bus && <div className="metadata-wide"><small>Platform</small><b>{formatPlatform(entry.build)}</b></div>}
        <div className="metadata-wide"><small>Dimensions</small><b>{formatDimensions(metadata.dimensions_m)}</b></div>
        {metadata.launch_epoch && <div><small>Launch</small><b>{formatDate(metadata.launch_epoch)}</b></div>}
        {metadata.operators.length > 0 && <div className="metadata-wide"><small>Operator</small><b>{metadata.operators.join(' · ')}</b></div>}
      </div>
      <div className="metadata-credit"><a href="https://discosweb.esoc.esa.int/" target="_blank" rel="noreferrer">ESA DISCOSweb</a>{entry.build && <> · platform from <a href="https://planet4589.org/space/gcat/" target="_blank" rel="noreferrer">GCAT</a>{entry.build.bus_source === 'Wikidata' && <> and <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">Wikidata</a></>}</>} · {entry.cache_stale ? 'cached · last successful refresh ' : 'updated '}<LocalTime value={entry.fetched_at}/></div>
    </> : <StatusMessage message={message} error={error}/>}
    {note}
  </section>
}

export function MissionSummary({ url }: { url: string }) {
  const [result, setResult] = useState<MissionSummaryResponse | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const { attempt, retryLater } = useRetry()

  useEffect(() => {
    const controller = new AbortController()
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status))
        const data = await response.json() as MissionSummaryResponse
        if (controller.signal.aborted) return
        setResult(data)
        setUnavailable(false)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setUnavailable(true)
        retryLater(error)
      })
    return () => controller.abort()
  }, [url, attempt, retryLater])

  return <section className="about-card mission-card" aria-label="Mission summary">
    {result?.summary && result.source_url ? <>
      <p>{result.summary}</p>
      <div className="metadata-credit">
        Excerpt from <a href={result.source_url} target="_blank" rel="noreferrer">Wikipedia</a> ·{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
      </div>
    </> : <StatusMessage
      message={unavailable ? 'Mission summary is temporarily unavailable.' :
        result ? 'No published mission summary was found for this spacecraft.' : 'Loading mission summary…'}
      error={unavailable}
    />}
  </section>
}
