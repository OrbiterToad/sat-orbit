import { useState } from 'react'
import { useWikipediaSummary } from '../far/wikipedia'

/** English Wikipedia article for each body shown in Selected object. */
const WIKI_TITLES: Record<string, string> = {
  mercury: 'Mercury (planet)', venus: 'Venus', moon: 'Moon', mars: 'Mars', jupiter: 'Jupiter',
  phobos: 'Phobos (moon)', deimos: 'Deimos (moon)',
  titan: 'Titan (moon)', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', pluto: 'Pluto',
  io: 'Io (moon)', europa: 'Europa (moon)', ganymede: 'Ganymede (moon)', callisto: 'Callisto (moon)', mimas: 'Mimas (moon)',
  enceladus: 'Enceladus', tethys: 'Tethys (moon)', dione: 'Dione (moon)', rhea: 'Rhea (moon)', iapetus: 'Iapetus (moon)',
  charon: 'Charon (moon)', ceres: 'Ceres (dwarf planet)', makemake: 'Makemake', eris: 'Eris (dwarf planet)',
}

/** Planet card: the article's lead photo, our one-line summary and a short Wikipedia intro. */
export function PlanetIntro({ planet, title, summary }: { planet: string; title: string; summary: string }) {
  const wiki = WIKI_TITLES[planet] ?? title
  const { result, state } = useWikipediaSummary(wiki, 420)
  const [brokenImage, setBrokenImage] = useState<string | null>(null)
  const image = result?.image && brokenImage !== result.image.src ? result.image : null
  return <section className="about-card planet-summary">
    {image ? <figure className="planet-photo">
      <img src={image.src} alt={`${title}, photographed by a spacecraft or telescope`} loading="lazy"
        onError={() => setBrokenImage(image.src)}/>
    </figure> : state === 'loading' && !result ? <div className="planet-photo planet-photo-loading" aria-hidden="true"/> : null}
    <p>{summary}</p>
    {result && <p className="planet-wiki">{result.summary}</p>}
    {result && <div className="metadata-credit">
      Excerpt from <a href={result.url} target="_blank" rel="noreferrer">Wikipedia</a> (
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>)
      {image && <> · <a href={image.filePage} target="_blank" rel="noreferrer">photo credit and licence</a></>}
    </div>}
  </section>
}
