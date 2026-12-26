import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { ImageCredit, imageAlt, imageTitle, type ImageResult } from './SatelliteImage'
import './image-viewer.css'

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

function FullImage({ image, alt }: { image: ImageResult; alt: string }) {
  const [fullUrl, setFullUrl] = useState<string>()
  const [status, setStatus] = useState<'loading' | 'ready' | 'preview'>('loading')
  const [previewFailed, setPreviewFailed] = useState(false)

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
      <img src={image.image_url} alt={status === 'ready' ? '' : alt} hidden={status === 'ready' || previewFailed} onError={() => setPreviewFailed(true)}/>
      {fullUrl && <img src={fullUrl} alt={status === 'ready' ? alt : ''} hidden={status !== 'ready'}
        onLoad={() => setStatus('ready')} onError={() => { setFullUrl(undefined); setStatus('preview') }}/>}
    </div>
    <figcaption className="imagery-caption">
      <span role="status">{status === 'loading' ? 'Loading full-size image…' : status === 'preview' ? previewFailed ? 'This picture could not load.' : 'Full-size image unavailable. Showing the preview.' : ''}</span>
      <ImageCredit image={image}/>
      {fullUrl && status === 'ready' && <a href={fullUrl} target="_blank" rel="noreferrer">Open image file</a>}
    </figcaption>
  </figure>
}

function isOutside(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const bounds = event.currentTarget.getBoundingClientRect()
  return event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom
}

/** The full-size image window. Back and Next step through every picture in the Images tab, going round at the ends. */
export function ImageViewer({ images, index, onIndex, onClose }: {
  images: ImageResult[]
  index: number
  onIndex: (index: number) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pressedOutside = useRef(false)
  const heading = useId()
  const image = images[index]
  const several = images.length > 1
  const step = (by: number) => onIndex((index + by + images.length) % images.length)

  useLayoutEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])

  return <dialog className="settings-modal image-dialog" ref={dialog} aria-labelledby={heading} onClose={onClose}
    // A click or tap outside closes the window, but dragging out of it (selecting the caption) does not.
    onPointerDown={(event) => { pressedOutside.current = isOutside(event) }}
    onClick={(event) => { if (pressedOutside.current && isOutside(event)) event.currentTarget.close() }}
    onKeyDown={(event) => {
      if (!several || event.altKey || event.ctrlKey || event.metaKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
      event.preventDefault()
      step(event.key === 'ArrowLeft' ? -1 : 1)
    }}>
    <div className="image-dialog-bar">
      {several && <div className="image-dialog-steps" role="group" aria-label="Browse images">
        <button type="button" className="filter" onClick={() => step(-1)}><ChevronLeft size={16} aria-hidden="true"/> Back</button>
        <span role="status" aria-label={`Image ${index + 1} of ${images.length}`}>{index + 1} / {images.length}</span>
        <button type="button" className="filter" onClick={() => step(1)}>Next <ChevronRight size={16} aria-hidden="true"/></button>
      </div>}
      <button type="button" className="icon-button" aria-label="Close image" onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true"/></button>
    </div>
    <h2 id={heading}>{imageTitle(image)}</h2>
    <FullImage key={image.image_url} image={image} alt={imageAlt(image)}/>
  </dialog>
}
