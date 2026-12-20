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

export type FamilyShape = { code: string; dims: ShapeDimensions | undefined; why: string; label: string }

/** The family drawing for a satellite, or null to use ESA's code as it is. */
export function familyShape(name: string | null | undefined, esaCode: string | null, esaDims?: ShapeDimensions): FamilyShape | null {
  if (!name) return null
  const family = FAMILIES.find((f) => f.match.test(name.trim()))
  if (!family) return null
  const hasEsaSize = Boolean(esaDims && Object.values(esaDims).some((value) => value != null))
  const dims = hasEsaSize ? { ...esaDims, reflector: family.dims?.reflector ?? null } : family.dims
  if (family.add) {
    if (!esaCode) return null
    return { code: `${esaCode} + ${family.add}`, dims, why: family.why, label: family.label }
  }
  if (family.code && (!family.onlyIfMissing || !esaCode)) return { code: family.code, dims, why: family.why, label: family.label }
  return null
}
