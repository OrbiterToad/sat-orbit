import { escapeHtml, GUIDE_PAGES, type GuidePage } from './pages'

/** The public address. Search engines need full addresses in canonical links and the sitemap. */
export const SITE_URL = 'https://orbitertoad.github.io/sat-orbit/'

const css = `
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#070c12;color:#d3dce8;font:1rem/1.65 'DM Sans',system-ui,sans-serif}
header,main,footer{max-width:960px;margin:0 auto;padding:0 20px}
header{display:flex;align-items:center;justify-content:space-between;padding-top:18px;padding-bottom:18px}
a{color:#8cc4f0}
a:hover{color:#e6c37c}
a:focus-visible,.table:focus-visible{outline:2px solid #e6c37c;outline-offset:3px;border-radius:3px}
.brand{display:flex;align-items:center;gap:10px;color:#e7edf7;font:700 1.25rem 'Space Grotesk','DM Sans',system-ui,sans-serif;text-decoration:none}
.brand img{width:32px;height:32px}
.brand span{color:#e6c37c}
h1,h2{color:#e7edf7;font-family:'Space Grotesk','DM Sans',system-ui,sans-serif;line-height:1.2;text-wrap:balance}
h1{margin:20px 0 24px;font-size:clamp(1.75rem,5vw,2.5rem)}
h2{margin:40px 0 10px;font-size:1.375rem}
p,ul,ol{max-width:68ch}
li{margin:6px 0}
.view{display:block;width:min(100%,540px);height:auto;border-radius:10px}
.open{display:inline-block;margin:18px 0 8px;padding:12px 20px;border-radius:8px;background:#e6c37c;color:#15120c;font-weight:600;text-decoration:none}
.open:hover{background:#f0d39a;color:#15120c}
.table{margin:24px 0;overflow-x:auto}
table{width:100%;min-width:820px;border-collapse:collapse;font-size:.9375rem;line-height:1.5}
caption{padding:0 0 8px;color:#e7edf7;font-weight:600;text-align:left}
th,td{padding:10px 16px 10px 0;border-bottom:1px solid #1d2733;text-align:left;vertical-align:top}
thead th{color:#9eaab9;font-weight:500}
tbody th{min-width:130px;font-weight:600}
td:nth-child(2){white-space:nowrap}
td:not(:last-child){font-variant-numeric:tabular-nums}
footer{margin-top:56px;padding-top:20px;padding-bottom:40px;border-top:1px solid #1d2733}
footer ul{display:flex;flex-wrap:wrap;gap:4px 22px;max-width:none;margin:0;padding:0;list-style:none}
`

/** JSON for a script element; `<` is escaped so no text can close it. */
const jsonLd = (data: object) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`

/** A whole guide page. Links are relative, so it works under any base path. */
export function renderGuidePage(page: GuidePage) {
  const url = `${SITE_URL}${page.slug}/`
  const title = escapeHtml(page.title)
  const description = escapeHtml(page.description)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<meta name="theme-color" content="#070c12"/>
<title>${title}</title>
<meta name="description" content="${description}"/>
<link rel="canonical" href="${url}"/>
<link rel="icon" href="../favicon.svg" type="image/svg+xml"/>
<link rel="icon" href="../favicon-32.png" type="image/png" sizes="32x32"/>
<meta property="og:type" content="article"/>
<meta property="og:site_name" content="sat-orbit"/>
<meta property="og:title" content="${title}"/>
<meta property="og:description" content="${description}"/>
<meta property="og:url" content="${url}"/>
<meta property="og:image" content="${SITE_URL}og-preview.jpg"/>
<meta name="twitter:card" content="summary_large_image"/>
${jsonLd({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'sat-orbit', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: page.heading, item: url },
    ],
  })}
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap"/>
<style>${css}</style>
</head>
<body>
<header><a class="brand" href="../"><img src="../favicon.svg" alt="" width="32" height="32"/><strong>sat<span>·</span>orbit</strong></a></header>
<main>
<h1>${escapeHtml(page.heading)}</h1>
<img class="view" src="../guide-images/${page.image.file}" alt="${escapeHtml(page.image.alt)}" width="540" height="375"/>
<a class="open" href="../?${escapeHtml(page.open.query)}">${escapeHtml(page.open.label)}</a>
${page.body}
</main>
<footer><nav aria-label="More about sat-orbit"><ul>
<li><a href="../">Live map</a></li>
${GUIDE_PAGES.filter(({ slug }) => slug !== page.slug).map(({ slug, heading }) => `<li><a href="../${slug}/">${escapeHtml(heading)}</a></li>`).join('\n')}
</ul></nav></footer>
</body>
</html>
`
}

/** Shown in place of the app where scripts don't run, which includes most AI assistants. */
export const renderNoScript = () => `<noscript>
<style>.boot-screen{display:none}.no-script{max-width:68ch;margin:0 auto;padding:40px 20px;font:1rem/1.65 'DM Sans',system-ui,sans-serif}.no-script a{color:var(--boot-accent)}</style>
<div class="no-script">
<h1>sat-orbit: live satellite tracker and 3D solar system map</h1>
<p>sat-orbit is a free website that shows where satellites and spacecraft are, on a 3D map that reaches from Earth’s surface to Voyager 1. Follow the International Space Station, see when satellites pass over you, and fly to the planets, deep-space probes and landing sites on the Moon and Mars.</p>
<p>The map needs JavaScript. These pages work without it:</p>
<ul>
${GUIDE_PAGES.map(({ slug, heading, description }) => `<li><a href="./${slug}/">${escapeHtml(heading)}</a>: ${escapeHtml(description)}</li>`).join('\n')}
</ul>
</div>
</noscript>`

export const renderSitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...GUIDE_PAGES.map(({ slug }) => `${slug}/`)].map((path) => `<url><loc>${SITE_URL}${path}</loc></url>`).join('\n')}
</urlset>
`
