import { useState } from 'react'
import { model, type NasaModel } from './nasaModels'
import { LazyModelViewer } from './LazyModelViewer'
import { chooseWithArrows } from '../a11y/arrowChoice'
import './shape.css'

type Labelled = { label: string; model: NasaModel }

const LUNAR_MODULE: Labelled = { label: 'Lunar Module', model: model('Apollo Lunar Module', 0.7, true) }
const VIKING: Labelled = { label: 'Viking lander', model: model('Viking Lander', 1.8, true) }

/** NASA 3D models for landing sites, by site name (far/surfaceSites.ts). Landers keep their own colours. */
const SITE_MODELS: Record<string, Labelled[]> = {
  'Apollo 11': [LUNAR_MODULE], 'Apollo 12': [LUNAR_MODULE], 'Apollo 14': [LUNAR_MODULE],
  'Apollo 15': [LUNAR_MODULE], 'Apollo 16': [LUNAR_MODULE], 'Apollo 17': [LUNAR_MODULE],
  'Viking 1': [VIKING], 'Viking 2': [VIKING],
  'Perseverance and Ingenuity': [
    { label: 'Perseverance', model: model('Mars 2020 Perseverance Rover', 5.0, true) },
    { label: 'Ingenuity', model: model('Ingenuity Mars Helicopter', 2.0, true) },
  ],
  Huygens: [{ label: 'Huygens probe', model: model('Cassini-Huygens (A)', 1.0, true, 'Cassini-Huygens (A) (without Cassini).glb') }],
}

/** The 3D model card for a landing site, with a tab per craft where a site has two (Perseverance and Ingenuity). */
export function SiteModel({ siteName }: { siteName: string }) {
  const models = SITE_MODELS[siteName]
  const [index, setIndex] = useState(0)
  if (!models) return null
  const current = models[Math.min(index, models.length - 1)]
  return <section className="tle-card data-card shape-figure" aria-label={`3D model of ${current.label}`}>
    {models.length > 1 && <div className="shape-tabs" role="tablist" aria-label="Craft at this site" onKeyDown={chooseWithArrows}>
      {models.map((entry, i) => <button key={entry.label} type="button" role="tab" aria-selected={i === index} aria-controls="site-model" tabIndex={i === index ? 0 : -1} onClick={() => setIndex(i)}>{entry.label}</button>)}
    </div>}
    <div {...models.length > 1 && { id: 'site-model', role: 'tabpanel', 'aria-label': current.label }}>
    <LazyModelViewer key={current.model.url} url={current.model.url} label={current.label} page={current.model.page} ownColours={current.model.ownColours}/>
    </div>
  </section>
}
