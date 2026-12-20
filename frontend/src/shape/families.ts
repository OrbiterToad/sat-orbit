/**
 * Family templates: hand-made shape codes for satellite families whose ESA DISCOS shape code
 * misses what they look like, or that ESA hasn't described yet. Matched by catalogue name.
 * Codes use the words in shapeDrawing.ts; "Reflector", "Petal" and "Array" are our own.
 */
import type { ShapeDimensions } from './shapeDrawing'

type Family = {
  label: string
  match: RegExp
  /** Parts added to ESA's own code (sizes stay ESA's). */
  add?: string
  /** A whole code that replaces ESA's. With `onlyIfMissing`, used only when ESA has no shape. */
  code?: string
  onlyIfMissing?: boolean
  /** Sizes used when ESA has none; `reflector` is always taken from here. */
  dims?: ShapeDimensions
  /** One line, shown under the drawing: why it differs from ESA's code. */
  why: string
}

const FAMILIES: Family[] = [
  {
    // NASA's tracking and data relay satellites: two 4.9 m dishes (first and second generation; ~4.6 m on 8 and later).
    label: 'TDRS', match: /^TDRS\b/i, add: '2 Reflector', dims: { reflector: 4.8 },
    why: 'ESA’s shape code leaves out the two big dish antennas, added here from NASA’s design',
  },
  {
    // Six panels round the base like a windmill, two dishes on top.
    label: 'Molniya', match: /^MOLNIYA\b/i, code: 'Cyl + 6 Petal + 2 Dish',
    why: 'Its six solar panels splay round the base like a windmill, drawn here from the Molniya design',
  },
  {
    // Gen 1 bus: about 1 × 1 × 1.3 m, two solar wings, two steerable Ka-band gateway dishes.
    // Span from the Science Museum's full-size replica (4.3 m across).
    label: 'OneWeb', match: /^ONEWEB\b/i, code: 'Box + 2 Pan + 2 Dish', onlyIfMissing: true,
    dims: { width: 1, height: 1.3, depth: 1, span: 4.3 },
    why: 'ESA has no shape for it yet, so it is drawn from the first-generation OneWeb design (newer ones may differ)',
  },
  {
    // AST SpaceMobile BlueBirds: a huge flat phased-array antenna with a small bus behind it.
    label: 'BlueBird', match: /^(SPACEMOBILE|BLUEBIRD)\b/i, code: 'Box + 1 Array',
    why: 'Its huge flat antenna is drawn face-on, from the BlueBird design',
  },
]

/**
 * Telecom platforms (from GCAT's or Wikidata's "bus"): a box with two long wings and big east and
 * west antenna reflectors, about 2.4 m across. ESA's codes leave the reflectors out or list them as
 * small dishes, so the dishes are swapped for reflectors.
 */
const TELECOM_BUS = /^(SSL-1300|LS-1300|FS-1300|Eurostar|A2100|BSS-60[12]|BSS-70[12]|HS-601|HS-702|DFH-[34]|Spacebus|I-?[1-6]K|Ekspress-[12]000|OSC Star|GEOStar|Star-2|AS[-\s]?4000|LM ?2100)/i

/** Build data from GCAT (or Wikidata for the bus), sent by the API as `build`. */
export type SpacecraftBuild = {
  bus: string | null; manufacturer: string | null; shape: string | null
  length_m: number | null; diameter_m: number | null; span_m: number | null; source?: string; bus_source?: string
}

export type FamilyShape = { code: string; dims: ShapeDimensions | undefined; why: string; label: string }

const hasSize = (dims?: ShapeDimensions) => Boolean(dims && Object.values(dims).some((value) => value != null))

/** The template drawing for a satellite, or null to use ESA's code as it is. */
export function familyShape(name: string | null | undefined, esaCode: string | null, esaDims?: ShapeDimensions,
  build?: SpacecraftBuild | null, mission?: string | null): FamilyShape | null {
  const family = name ? FAMILIES.find((f) => f.match.test(name.trim())) : undefined
  if (family) return fromFamily(family, esaCode, esaDims)
  const bus = build?.bus?.replace(/\?$/, '') ?? null
  // The same platforms also carry weather and navigation craft (GOES-R and GPS III are A2100s), which
  // don't have the big reflectors, so only communications missions get them.
  if (bus && TELECOM_BUS.test(bus) && /communic/i.test(mission ?? '')) {
    const base = esaCode ?? build?.shape ?? 'Box + 2 Pan'
    const parts = base.split('+').map((part) => part.trim()).filter((part) => !/dish|ant/i.test(part))
    const dims = hasSize(esaDims) ? esaDims : gcatDims(build)
    // Reflectors are about as wide as the body: 2.4–3.5 m on these platforms.
    const reflector = Math.min(Math.max(dims?.width ?? dims?.diameter ?? 2.6, 2.4), 3.5)
    return { code: `${parts.join(' + ')} + 2 Reflector`, dims: { ...dims, reflector }, label: bus,
      why: `Drawn as a ${bus} platform, with its big east and west antenna reflectors (platform from ${build?.bus_source ?? 'GCAT'})` }
  }
  if (!esaCode && build?.shape) {
    return { code: build.shape, dims: gcatDims(build), label: 'GCAT', why: 'Drawn from GCAT’s shape and sizes, as ESA has none yet' }
  }
  return null
}

function gcatDims(build?: SpacecraftBuild | null): ShapeDimensions | undefined {
  if (!build) return undefined
  return { height: build.length_m, diameter: build.diameter_m, span: build.span_m }
}

function fromFamily(family: Family, esaCode: string | null, esaDims?: ShapeDimensions): FamilyShape | null {
  const hasEsaSize = hasSize(esaDims)
  const dims = hasEsaSize ? { ...esaDims, reflector: family.dims?.reflector ?? null } : family.dims
  if (family.add) {
    if (!esaCode) return null
    return { code: `${esaCode} + ${family.add}`, dims, why: family.why, label: family.label }
  }
  if (family.code && (!family.onlyIfMissing || !esaCode)) return { code: family.code, dims, why: family.why, label: family.label }
  return null
}
