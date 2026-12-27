import { useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { formatDate } from './format'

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

/** Wikimedia titles are file names. */
export const imageTitle = (image: ImageResult) => image.title.replace(/\.(?:jpe?g|png|webp|gif|svg)$/i, '') || 'Satellite imagery'
export const imageAlt = (image: ImageResult) => [imageTitle(image), image.platform, image.imagery_date].filter(Boolean).join(', ')

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** "2011-10-03T22:39" and "Taken on 8 November 2021, 05:48" as "3 Oct 2011" and "8 Nov 2021"; anything vaguer ("circa 1997") as it is. */
function captionDate(value: string | null | undefined) {
  const iso = value?.match(/^(\d{4}-\d{2}-\d{2})(?:[T ]|$)/)
  if (iso) return formatDate(iso[1])
  const written = value?.match(/^(?:Taken on )?(\d{1,2}) ([A-Za-z]+) (\d{4})(?:,|$)/)
  const month = written ? MONTHS.indexOf(written[2].toLowerCase()) : -1
  return written && month >= 0 ? formatDate(Date.UTC(Number(written[3]), month, Number(written[1]))) : value
}

export function ImageCredit({ image }: { image: ImageResult }) {
  // NASA gives a timestamp; Wikimedia dates are free text such as "Taken on 8 November 2021".
  const date = captionDate(image.imagery_date || image.date_created)
  const credit = image.credit === image.source ? undefined : image.credit
  return <>
    <span>{[image.illustration && 'Illustration or model', image.platform, date, credit].filter(Boolean).join(' · ')}</span>
    <span><a href={image.source_url} target="_blank" rel="noreferrer">{image.source}</a>{image.layer_id && ` · ${image.layer_id}`}</span>
    {image.category !== 'mission_related' && image.note && <p>{image.note}</p>}
  </>
}

/** One picture in the Images tab. Its preview opens the full-size window. */
export function SatelliteImage({ image, onOpen, onFailed }: {
  image: ImageResult
  onOpen: (image: ImageResult) => void
  /** The preview could not load, so the picture is left out of the full-size window. */
  onFailed: (image: ImageResult) => void
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const title = imageTitle(image)

  return <figure className="image-entry">
    {status !== 'error' && <button type="button" className="image-preview" disabled={status !== 'ready'}
      aria-label={`View full-size image: ${title}`} aria-haspopup="dialog" onClick={() => onOpen(image)}>
      <img src={image.image_url} loading="lazy" alt={imageAlt(image)} onLoad={() => setStatus('ready')}
        onError={() => { setStatus('error'); onFailed(image) }}/>
      <span>{status === 'ready' ? <><Maximize2 size={15} aria-hidden="true"/> View full size</> : 'Downloading preview…'}</span>
    </button>}
    <figcaption className="imagery-caption">
      <b>{title}</b>
      <ImageCredit image={image}/>
      {status === 'error' && <span role="status" className="status-message-error">Preview could not load.</span>}
    </figcaption>
  </figure>
}
