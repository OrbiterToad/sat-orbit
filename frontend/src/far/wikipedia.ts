import { useEffect, useState } from 'react'

type WikiImage = { source: string; width: number; height: number }
type WikiSummaryResponse = {
  extract?: string
  type?: string
  description?: string
  thumbnail?: WikiImage
  originalimage?: WikiImage
  content_urls?: { desktop?: { page?: string } }
}

export type WikipediaSummary = {
  summary: string
  url: string
  /** The article's lead image, if it has one. */
  image?: { src: string; filePage: string }
}

/** Shortens a Wikipedia intro to whole sentences. */
export function shortenExtract(text: string, limit = 600) {
  if (text.length <= limit) return text
  const cut = text.slice(0, limit)
  const end = cut.lastIndexOf('. ')
  return end > 200 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`
}

/** The Wikimedia page for an uploaded file, where its author and licence are listed. */
function filePage(source: string) {
  const match = source.split('?')[0].match(/\/wikipedia\/(commons|en)\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/)
  if (!match) return source
  const host = match[1] === 'commons' ? 'commons.wikimedia.org' : 'en.wikipedia.org'
  return `https://${host}/wiki/File:${match[2]}`
}

/**
 * Intro (and lead image) of an English Wikipedia article, fetched straight from Wikipedia's
 * REST API, which allows browser requests.
 */
export function useWikipediaSummary(title: string, limit = 600) {
  const [result, setResult] = useState<WikipediaSummary | null>(null)
  const [state, setState] = useState<'loading' | 'missing' | 'error'>('loading')
  useEffect(() => {
    const controller = new AbortController()
    setResult(null)
    setState('loading')
    const path = encodeURIComponent(title.replace(/ /g, '_'))
    fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${path}`, { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) { setState('missing'); return }
        if (!response.ok) throw new Error('Wikipedia lookup failed')
        const data = await response.json() as WikiSummaryResponse
        const summary = data.type !== 'disambiguation' ? data.extract?.trim() : ''
        if (!summary) { setState('missing'); return }
        const lead = data.thumbnail ?? data.originalimage
        setResult({
          summary: shortenExtract(summary, limit),
          url: data.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${path}`,
          image: lead ? { src: lead.source, filePage: filePage(data.originalimage?.source ?? lead.source) } : undefined,
        })
      })
      .catch(() => { if (!controller.signal.aborted) setState('error') })
    return () => controller.abort()
  }, [title, limit])
  return { result, state }
}
