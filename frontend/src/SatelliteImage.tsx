import { useEffect, useId, useRef, useState } from 'react'
import { Maximize2, X } from 'lucide-react'

export type ImageResult = {
  category: 'spacecraft' | 'direct_platform' | 'mission_related'
  title: string
  image_url: string
  source: string
  source_url: string
  date_created?: string | null
  credit?: string
  note?: string
  /** A drawing, rendering or scale model instead of a photo of the real craft. */
  illustration?: boolean
  platform?: string
  layer_id?: string
  imagery_date?: string
}

async function getFullImageUrl(image: ImageResult, signal: AbortSignal): Promise<string | undefined> {
  const preview = new URL(image.image_url)
  if (image.category === 'direct_platform' && preview.origin === 'https://gibs.earthdata.nasa.gov') {
    preview.searchParams.set('WIDTH', '1920')
    preview.searchParams.set('HEIGHT', '960')
    return preview.href
  }
  if (preview.origin === 'https://thumb.wikimedia.org' || preview.origin === 'https://upload.wikimedia.org') {
    return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(image.title)}`
  }
  const nasaId = image.source_url.match(/^https:\/\/images\.nasa\.gov\/details\/([^/?#]+)\/?$/)?.[1]
  if (!nasaId || preview.origin !== 'https://images-assets.nasa.gov') return

  const response = await fetch(`https://images-api.nasa.gov/asset/${encodeURIComponent(decodeURIComponent(nasaId))}`, { signal })
  if (!response.ok) return
  const manifest = await response.json() as { collection?: { items?: { href?: string }[] } }
  const candidates = (manifest.collection?.items ?? [])
    .map((item) => item.href)
    .filter((href): href is string => typeof href === 'string' && /^https?:\/\/images-assets\.nasa\.gov\/image\//i.test(href))
    .map((href) => new URL(href))
    .filter(({ pathname }) => /\.(?:jpe?g|png|webp|gif|avif)$/i.test(pathname))
  for (const size of ['orig', 'large', 'medium', 'small']) {
    const candidate = candidates.find(({ pathname }) => pathname.toLowerCase().includes(`~${size}.`))
    if (candidate) {
      candidate.protocol = 'https:'
      return candidate.href
    }
  }
}

function ImageCredit({ image }: { image: ImageResult }) {
  const date = image.imagery_date || image.date_created?.slice(0, 10)
  const credit = image.credit === image.source ? undefined : image.credit
  return <>
    <span>{[image.illustration && 'Illustration or model', image.platform, date || 'Date not supplied', credit].filter(Boolean).join(' · ')}</span>
    <span><a href={image.source_url} target="_blank" rel="noreferrer">{image.source}</a>{image.layer_id && ` · ${image.layer_id}`}</span>
    {image.category !== 'mission_related' && image.note && <p>{image.note}</p>}
  </>
}

function FullImage({ image, alt }: { image: ImageResult; alt: string }) {
  const [fullUrl, setFullUrl] = useState<string>()
  const [status, setStatus] = useState<'loading' | 'ready' | 'preview'>('loading')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    getFullImageUrl(image, signal).then((url) => {
      if (signal.aborted) return
      if (url && url !== image.image_url) setFullUrl(url)
      else setStatus('preview')
    }).catch(() => { if (!signal.aborted) setStatus('preview') })
    return () => controller.abort()
  }, [image])

  return <figure className="full-image">
    <div className="full-image-frame">
      <img src={image.image_url} alt={status === 'ready' ? '' : alt} hidden={status === 'ready'}/>
      {fullUrl && <img src={fullUrl} alt={status === 'ready' ? alt : ''} hidden={status !== 'ready'}
        onLoad={() => setStatus('ready')} onError={() => { setFullUrl(undefined); setStatus('preview') }}/>}
    </div>
    <figcaption className="imagery-caption">
      <span role="status">{status === 'loading' ? 'Loading full-size image…' : status === 'preview' ? 'Full-size image unavailable. Showing the preview.' : ''}</span>
      <ImageCredit image={image}/>
      {fullUrl && status === 'ready' && <a href={fullUrl} target="_blank" rel="noreferrer">Open image file</a>}
    </figcaption>
  </figure>
}

export function SatelliteImage({ image }: { image: ImageResult }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  // Wikimedia titles are file names.
  const title = image.title.replace(/\.(?:jpe?g|png|webp|gif|svg)$/i, '') || 'Satellite imagery'
  const alt = [title, image.platform, image.imagery_date].filter(Boolean).join(', ')

  return <>
    <figure className="image-entry">
      {status !== 'error' && <button type="button" className="image-preview" disabled={status !== 'ready'}
        aria-label={`View full-size image: ${title}`} aria-haspopup="dialog" onClick={() => {
          dialog.current?.showModal()
          setOpen(true)
        }}>
        <img src={image.image_url} loading="lazy" alt={alt} onLoad={() => setStatus('ready')} onError={() => setStatus('error')}/>
        <span>{status === 'ready' ? <><Maximize2 size={15} aria-hidden="true"/> View full size</> : 'Downloading preview…'}</span>
      </button>}
      <figcaption className="imagery-caption">
        <b>{title}</b>
        <ImageCredit image={image}/>
        {status === 'error' && <span role="status" className="status-message-error">Preview could not load. Reload images to try again.</span>}
      </figcaption>
    </figure>
    <dialog className="settings-modal image-dialog" ref={dialog} aria-labelledby={heading} onClose={() => setOpen(false)}>
      <header>
        <h2 id={heading}>{title}</h2>
        <form method="dialog"><button className="icon-button" type="submit" aria-label="Close image"><X size={18} aria-hidden="true"/></button></form>
      </header>
      {open && <FullImage image={image} alt={alt}/>}
    </dialog>
  </>
}
