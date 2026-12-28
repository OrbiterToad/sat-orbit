import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { GUIDE_PAGES } from './src/guide/pages'
import { renderGuidePage, renderNoScript, renderSitemap } from './src/guide/layout'

const imagePath = (file: string) => new URL(`./src/places/images/${file}`, import.meta.url)

/** Writes the guide pages and sitemap next to the app, and the text shown where scripts don't run. */
export function guidePages(): Plugin {
  const files = new Map<string, () => string | Uint8Array>([
    ['sitemap.xml', renderSitemap],
    ...GUIDE_PAGES.map((page) => [`${page.slug}/index.html`, () => renderGuidePage(page)] as const),
    ...GUIDE_PAGES.map(({ image }) => [`guide-images/${image.file}`, () => readFileSync(imagePath(image.file))] as const),
  ])
  const types: Record<string, string> = { html: 'text/html; charset=utf-8', xml: 'application/xml', webp: 'image/webp' }
  return {
    name: 'sat-orbit-guide-pages',
    transformIndexHtml: (html) => html.replace('<!-- guide:noscript -->', renderNoScript),
    generateBundle() {
      for (const [fileName, content] of files) this.emitFile({ type: 'asset', fileName, source: content() })
    },
    // The dev server has no build output, so it answers from the same list.
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? '').split('?')[0].replace(/^\//, '').replace(/\/$/, '/index.html')
        const content = files.get(path)
        if (!content) return next()
        response.setHeader('Content-Type', types[path.split('.').pop() ?? ''] ?? 'text/plain')
        response.end(content())
      })
    },
  }
}
