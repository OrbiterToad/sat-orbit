import './body-swatch.css'

/** A rough surface colour per body, for its round swatch. */
const SWATCH: Record<string, string> = {
  sun: 'radial-gradient(circle at 35% 35%, #fff4c2, #ffb52e 55%, #e8741a)',
  mercury: 'radial-gradient(circle at 35% 35%, #c9c2b8, #8a837a 70%, #5d5852)',
  venus: 'radial-gradient(circle at 35% 35%, #f6e2b3, #d9b26f 70%, #a9844a)',
  earth: 'radial-gradient(circle at 35% 35%, #9fd3ff, #2f78c4 60%, #1d4f86)',
  moon: 'radial-gradient(circle at 35% 35%, #e4e4e4, #a3a3a3 70%, #6e6e6e)',
  mars: 'radial-gradient(circle at 35% 35%, #f0a273, #c4572b 65%, #8a3519)',
  phobos: 'radial-gradient(circle at 35% 35%, #c4b6a8, #8d7f73 70%, #574d45)',
  deimos: 'radial-gradient(circle at 35% 35%, #ddcfbc, #ab9a84 70%, #6f6253)',
  jupiter: 'repeating-linear-gradient(180deg, #e8d3b0 0 3px, #c99a6b 3px 5px, #f1e3c8 5px 7px)',
  saturn: 'repeating-linear-gradient(180deg, #f3e2b6 0 3px, #d8bd85 3px 6px)',
  uranus: 'radial-gradient(circle at 35% 35%, #d6f6f8, #8fd4dc 65%, #5ea7b0)',
  neptune: 'radial-gradient(circle at 35% 35%, #a9c4ff, #3f63d6 65%, #263f96)',
  pluto: 'radial-gradient(circle at 35% 35%, #ead8c2, #c8b39a 65%, #8f7c66)',
  ceres: 'radial-gradient(circle at 35% 35%, #cfccc5, #96938d 70%, #5f5d59)',
  makemake: 'radial-gradient(circle at 35% 35%, #efc9b2, #c79f86 65%, #8a6450)',
  eris: 'radial-gradient(circle at 35% 35%, #ffffff, #dcdad6 65%, #a09e9a)',
  io: 'radial-gradient(circle at 35% 35%, #fff3a1, #e2c44f 65%, #b0862e)',
  europa: 'radial-gradient(circle at 35% 35%, #f4ece0, #cdbfa8 70%, #9b8b74)',
  titan: 'radial-gradient(circle at 35% 35%, #f6cf86, #d49a45 70%, #9c6a26)',
}
const swatch = (key: string) => SWATCH[key] ?? 'radial-gradient(circle at 35% 35%, #e6e9ec, #a9afb6 70%, #747a82)'

/** The round picture of the Sun, a planet or a moon, shared by Fly to and Quick switch. 'lagrange' is a dashed ring. */
export function BodySwatch({ body }: { body: string }) {
  const variant = body === 'saturn' ? ' ringed' : body === 'lagrange' ? ' lagrange' : ''
  return <i className={`body-swatch${variant}`} style={body === 'lagrange' ? undefined : { background: swatch(body) }} aria-hidden="true"/>
}
