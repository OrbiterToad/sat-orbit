/**
 * Draws a flat side view of a spacecraft from its ESA DISCOS shape code (such as "Hex Cyl + 1 Pan")
 * and its sizes, in metres, so the result is to scale. The output is SVG markup built only from
 * numbers and fixed strings, never from the shape text itself.
 */

export type ShapeDimensions = {
  width?: number | null; height?: number | null; depth?: number | null; diameter?: number | null; span?: number | null
  /** Our own addition, never from ESA: the diameter of side-mounted reflectors, where a family template knows it. */
  reflector?: number | null
}
/** ESA cross-section areas in m² (largest, smallest and average silhouette). */
export type CrossSection = { max?: number | null; min?: number | null; avg?: number | null }

type BodyKind = 'box' | 'cyl' | 'hex' | 'oct' | 'sphere' | 'cone' | 'trunc' | 'poly' | 'para' | 'irr'
type PartKind = 'pan' | 'ant' | 'rod' | 'dish' | 'arm' | 'wheel' | 'sail' | 'disk' | 'shield' | 'mirror' | 'reflector' | 'petal' | 'array'
export type ParsedShape = { body: BodyKind; extra: BodyKind | null; parts: Partial<Record<PartKind, number>> }

const PART_WORDS: [RegExp, PartKind][] = [
  [/^pan/, 'pan'], [/^ant/, 'ant'], [/^rod|^boom|^rail/, 'rod'], [/^dish/, 'dish'], [/^arm/, 'arm'], [/^wheel/, 'wheel'], [/^sail/, 'sail'],
  [/^disk|^disc|^plate/, 'disk'], [/^shield/, 'shield'], [/^mirror/, 'mirror'],
  // Our own words, used only by family templates (shape/families.ts): big side-mounted dishes,
  // panels splayed round the base like a windmill, and a large flat antenna array seen face-on.
  [/^reflector/, 'reflector'], [/^petal/, 'petal'], [/^array/, 'array'],
]

/**
 * A few craft whose ESA code can't describe them. JWST is "Box + 1 Dish + 2 Pan" in DISCOS: its
 * sunshield reads as two solar panels. "Shield" and "Mirror" are our own words, used only here.
 */
const SHAPE_OVERRIDES: Record<number, string> = {
  50463: 'Box + 1 Mirror + 1 Shield', // James Webb Space Telescope
}
export const shapeOverride = (noradId: number | null | undefined) => (noradId != null ? SHAPE_OVERRIDES[noradId] ?? null : null)

function bodyKind(text: string): BodyKind | null {
  const t = text.toLowerCase()
  if (/irr/.test(t)) return 'irr'
  if (/sphere|ellipsoid/.test(t)) return 'sphere'
  if (/trunc|flared/.test(t)) return 'trunc'
  if (/cone/.test(t)) return 'cone'
  if (/para/.test(t)) return 'para'
  if (/oct/.test(t)) return 'oct'
  if (/hex/.test(t) && /cyl|box|prism/.test(t)) return 'hex'
  if (/poly|hex/.test(t)) return 'poly'
  if (/cyl/.test(t)) return 'cyl'
  if (/box|cube|plate/.test(t)) return 'box'
  return null
}

export function parseShape(code: string): ParsedShape {
  const [first = '', ...rest] = code.split('+').map((part) => part.trim()).filter(Boolean)
  const parts: ParsedShape['parts'] = {}
  let extra: BodyKind | null = null
  for (const part of rest) {
    const match = part.toLowerCase().match(/^(\d+)?\s*(.+)$/)
    if (!match) continue
    const kind = PART_WORDS.find(([pattern]) => pattern.test(match[2]))?.[1]
    if (kind) parts[kind] = (parts[kind] ?? 0) + Number(match[1] ?? 1)
    else if (!extra) extra = bodyKind(match[2]) // "Box + Cyl + 2 Pan": a second body piece
  }
  return { body: bodyKind(first) ?? 'box', extra, parts }
}

// Colours come from the theme (theme/themes.css), so drawings follow the chosen colour theme.
const BODY = 'var(--shape-body)', PANEL = 'var(--shape-panel)', LINE = 'var(--shape-line)', FAINT = 'var(--shape-faint)'
const n = (value: number) => Number(value.toFixed(3))

// Extent of everything drawn, collected as it is drawn, so the view can be fitted without measuring the DOM.
let bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
function extend(x1: number, y1: number, x2 = x1, y2 = y1) {
  bounds.minX = Math.min(bounds.minX, x1, x2); bounds.maxX = Math.max(bounds.maxX, x1, x2)
  bounds.minY = Math.min(bounds.minY, y1, y2); bounds.maxY = Math.max(bounds.maxY, y1, y2)
}

export type Drawing = { markup: string; irregular: boolean; flat: boolean; box: { x: number; y: number; width: number; height: number } }

function finish(markup: string, irregular: boolean, flat: boolean): Drawing {
  const { minX, minY, maxX, maxY } = bounds
  return { markup, irregular, flat, box: { x: minX, y: minY, width: Math.max(maxX - minX, 1e-3), height: Math.max(maxY - minY, 1e-3) } }
}

export function drawShape(code: string, dims: ShapeDimensions = {}, xsect: CrossSection = {}): Drawing {
  const shape = parseShape(code)
  bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  if (shape.body === 'irr') return finish(drawStation(dims), true, false)
  if (shape.parts.shield) return finish(drawSunshieldTelescope(dims), false, false)
  if (shape.parts.array) return finish(drawFlatArray(dims), false, false)
  const out: string[] = []
  const { body, parts } = shape
  let w = dims.width ?? dims.diameter ?? dims.depth ?? 2
  let h = dims.height ?? w
  if (body === 'sphere') h = w = dims.diameter ?? Math.max(w, h)
  // A flat slab (Starlink) reads better from above, with its array running off the long side.
  const flat = body === 'box' && Boolean(dims.depth) && h < Math.min(w, dims.depth ?? w) * 0.25
  if (flat) { h = w; w = dims.depth ?? w }
  const span = dims.span ?? null
  const bh = Math.max(h, Math.max(w, h) * 0.12)
  const x0 = -w / 2, y0 = -bh / 2
  const size = Math.max(w, bh)
  const sw = size * 0.012 + 0.02

  // Solar panels.
  const panels = parts.pan ?? 0
  if (panels) {
    const alongside = panels === 2 && bh > w * 1.5 && (!span || span <= size * 1.05)
    if (alongside) {
      // Hubble-style: two tall wings beside the body, the long side along the body.
      const ph = bh * 0.55, reach = w * 0.7, boom = w * 0.18
      for (const dir of [-1, 1]) {
        const bx = dir * w / 2
        out.push(line(bx, 0, bx + dir * boom, 0, BODY, sw * 2))
        out.push(panel(dir > 0 ? bx + boom : bx - boom - reach, -ph / 2, reach, ph, sw))
      }
    } else {
      const sides = panels === 1 ? [1] : [-1, 1]
      const perSide = Math.ceil(panels / sides.length)
      const reach = span && span > w * 1.05 ? (panels === 1 ? span - w : (span - w) / 2) : size * 1.4
      const boom = flat ? reach * 0.02 : Math.min(reach * 0.12, size * 0.35)
      const len = reach - boom
      let pw = flat ? bh * 0.98 : Math.max(Math.min(len * 0.38, size * 0.9), bh * 0.6)
      // ESA's largest cross-section, less the body, gives the panel area when it is known.
      if (!flat && xsect.max && xsect.max > w * bh * 1.2) {
        const fromArea = (xsect.max - w * bh) / (len * panels)
        pw = Math.min(Math.max(fromArea, len * 0.15), len * 0.8)
      }
      for (const dir of sides) {
        const bx = dir * w / 2
        out.push(line(bx, 0, bx + dir * boom, 0, BODY, sw * 2))
        const segment = pw / perSide
        for (let i = 0; i < perSide; i++) {
          const px = dir > 0 ? bx + boom : bx - boom - len
          out.push(panel(px, -pw / 2 + i * segment + segment * 0.04, len, segment * 0.92, sw, flat))
        }
      }
    }
  }

  // Windmill panels (Molniya): splayed out and down from the base. Side on, three of the six show:
  // one each side at full length and one towards the viewer, foreshortened.
  if (parts.petal) {
    const len = span && span > w * 1.2 ? (span - w) / 2 : size * 0.9
    const pw = Math.min(len * 0.32, w * 0.9), base = y0 + bh * 0.88
    const petal = (dir: number, angle: number, reach: number) => {
      const a = angle * Math.PI / 180, ux = dir * Math.sin(a), uy = Math.cos(a), px = -uy * dir, py = ux * dir
      const sx = dir * w * 0.42, sy = base
      const pts: [number, number][] = [
        [sx + px * pw * 0.3, sy + py * pw * 0.3], [sx + ux * reach + px * pw / 2, sy + uy * reach + py * pw / 2],
        [sx + ux * reach - px * pw / 2, sy + uy * reach - py * pw / 2], [sx - px * pw * 0.3, sy - py * pw * 0.3]]
      for (const [x, y] of pts) extend(x, y)
      const mid = `M${n(sx)} ${n(sy)}L${n(sx + ux * reach)} ${n(sy + uy * reach)}`
      return `<path d="M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z" fill="${PANEL}"/><path d="${mid}" stroke="${LINE}" stroke-width="${n(sw)}"/>`
    }
    out.push(petal(1, 0, len * 0.55))
    for (const dir of [-1, 1]) out.push(petal(dir, 62, len))
  }

  // Big side-mounted reflectors (TDRS's 4.9 m single-access dishes, a telecom satellite's east and
  // west antennas): open mesh dishes on short arms, out past the top corners of the body.
  if (parts.reflector) for (let i = 0; i < Math.min(parts.reflector, 4); i++) {
    const dir = i % 2 ? 1 : -1, tier = Math.floor(i / 2)
    const r = (dims.reflector ?? Math.max(w, bh * 0.6)) / 2
    const cx = dir * (w / 2 + r * 0.85), cy = y0 - r * 0.35 + tier * r * 1.6
    out.push(line(dir * w * 0.4, y0 + bh * 0.15 + tier * r * 1.6, cx - dir * r * 0.15, cy + r * 0.3, BODY, sw * 2))
    extend(cx - r, cy - r * 0.62, cx + r, cy + r * 0.62)
    const ribs = [-0.6, 0, 0.6].map((f) => `M${n(cx + f * r)} ${n(cy - Math.sqrt(1 - f * f) * r * 0.6)}Q${n(cx + f * r * 0.4)} ${n(cy)} ${n(cx + f * r)} ${n(cy + Math.sqrt(1 - f * f) * r * 0.6)}`).join('')
    out.push(`<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(r)}" ry="${n(r * 0.6)}" fill="${BODY}" fill-opacity="0.35" stroke="${BODY}" stroke-width="${n(sw * 2)}"/><path d="${ribs}" fill="none" stroke="${BODY}" stroke-width="${n(sw)}"/>`)
    out.push(circle(cx, cy, r * 0.06, BODY))
  }

  // Second body piece (for "Box + Cyl"), drawn on top of the main body.
  if (shape.extra) {
    const ew = w * 0.6, eh = bh * 0.5
    out.push(bodyShape(shape.extra, -ew / 2, y0 - eh * 0.95, ew, eh, sw, false))
  }
  out.push(bodyShape(body, x0, y0, w, bh, sw, flat))
  const top = shape.extra ? y0 - bh * 0.47 : y0

  if (parts.dish) for (let i = 0; i < parts.dish; i++) {
    const r = size * (parts.dish > 1 ? 0.24 : 0.32), cx = (i - (parts.dish - 1) / 2) * r * 2.15, cy = top - size * 0.12
    out.push(line(cx, top, cx, cy, BODY, sw * 2))
    extend(cx - r, cy - r * 0.75, cx + r, cy)
    out.push(`<path d="M${n(cx - r)} ${n(cy - r * 0.55)}Q${n(cx)} ${n(cy + r * 0.45)} ${n(cx + r)} ${n(cy - r * 0.55)}Z" fill="${BODY}"/>`)
    out.push(`<ellipse cx="${n(cx)}" cy="${n(cy - r * 0.55)}" rx="${n(r)}" ry="${n(r * 0.16)}" fill="${LINE}" stroke="${BODY}" stroke-width="${n(sw * 2)}"/>`)
  }
  if (parts.ant) for (let i = 0; i < Math.min(parts.ant, 8); i++) {
    const count = Math.min(parts.ant, 8)
    const cx = x0 + w * (i + 1) / (count + 1) + (parts.dish ? w * 0.18 : 0), tip = top - size * 0.45
    out.push(line(cx, top, cx, tip, BODY, sw * 1.6))
    out.push(circle(cx, tip, size * 0.05, BODY))
  }
  if (parts.rod) for (let i = 0; i < Math.min(parts.rod, 8); i++) {
    // Rods (booms) splay out below the body, alternating sides.
    const dir = i % 2 ? 1 : -1, pair = Math.floor(i / 2)
    const len = (span && span > size * 1.5 ? span * 0.45 : size * 1.6) * (1 - pair * 0.12)
    const angle = (30 + pair * 22) * Math.PI / 180
    const sx = dir * w * 0.35, sy = bh / 2
    const ex = sx + dir * len * Math.sin(angle), ey = sy + len * Math.cos(angle)
    extend(sx, sy, ex, ey)
    out.push(`<line x1="${n(sx)}" y1="${n(sy)}" x2="${n(ex)}" y2="${n(ey)}" stroke="${BODY}" stroke-width="${n(sw * 1.3)}" stroke-linecap="round"/>`)
    out.push(circle(ex, ey, size * 0.04, BODY))
  }
  if (parts.arm) for (let i = 0; i < Math.min(parts.arm, 4); i++) {
    const dir = i % 2 ? -1 : 1, sx = dir * w / 2, sy = bh * 0.2
    const jx = sx + dir * size * 0.45, jy = sy + size * 0.35, ex = jx + dir * size * 0.35, ey = jy - size * 0.25
    extend(sx, sy, jx, jy); extend(ex, ey)
    out.push(`<polyline points="${n(sx)},${n(sy)} ${n(jx)},${n(jy)} ${n(ex)},${n(ey)}" fill="none" stroke="${BODY}" stroke-width="${n(sw * 2.4)}" stroke-linejoin="round" stroke-linecap="round"/>`)
    out.push(`<circle cx="${n(jx)}" cy="${n(jy)}" r="${n(size * 0.04)}" fill="${LINE}" stroke="${BODY}" stroke-width="${n(sw)}"/>`)
  }
  if (parts.wheel) for (let i = 0; i < Math.min(parts.wheel, 6); i++) {
    const count = Math.min(parts.wheel, 6)
    const r = size * 0.18, cx = count === 1 ? 0 : x0 - r + (w + 2 * r) * i / (count - 1), cy = y0 + bh + r * 1.2
    extend(cx - r, cy - r, cx + r, cy + r)
    out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="none" stroke="${BODY}" stroke-width="${n(sw * 2.2)}"/>`)
    out.push(line(cx, y0 + bh, cx, cy, BODY, sw * 1.5))
  }
  if (parts.disk) {
    // A wide flat disc under the body (Gaia's sunshield with its solar cells, WMAP's plate), as wide as the span.
    const r = Math.max((span ?? size * 2) / 2, w * 0.6), t = Math.max(r * 0.07, sw * 3), cy = y0 + bh + t * 0.6
    extend(-r, cy - t, r, cy + t)
    out.push(`<ellipse cx="0" cy="${n(cy)}" rx="${n(r)}" ry="${n(t)}" fill="${PANEL}"/>`)
    out.push(`<path d="M${n(-r * 0.5)} ${n(cy - t * 0.85)}V${n(cy + t * 0.85)}M0 ${n(cy - t)}V${n(cy + t)}M${n(r * 0.5)} ${n(cy - t * 0.85)}V${n(cy + t * 0.85)}" stroke="${LINE}" stroke-width="${n(sw)}"/>`)
  }
  if (parts.sail) {
    const r = size * 1.4
    extend(-r, -r, r, r)
    out.unshift(`<path d="M0 ${n(-r)}L${n(r)} 0L0 ${n(r)}L${n(-r)} 0ZM0 ${n(-r)}L0 ${n(r)}M${n(-r)} 0L${n(r)} 0" fill="${FAINT}" stroke="${PANEL}" stroke-width="${n(sw)}"/>`)
  }
  return finish(out.join(''), false, flat)
}

function line(x1: number, y1: number, x2: number, y2: number, colour: string, width: number) {
  extend(x1, y1, x2, y2)
  return `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${colour}" stroke-width="${n(width)}"/>`
}
function circle(cx: number, cy: number, r: number, colour: string) {
  extend(cx - r, cy - r, cx + r, cy + r)
  return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${colour}"/>`
}

function panel(x: number, y: number, len: number, ph: number, sw: number, strip = false) {
  // Cells about square, two across the short side; a strip is one row of cells, like Starlink's array.
  extend(x, y, x + len, y + ph)
  const cell = Math.min(len, ph) / 2
  const cols = strip ? Math.max(4, Math.round(len / ph * 4)) : Math.max(2, Math.round(len / cell))
  const rows = strip ? 1 : Math.max(2, Math.round(ph / cell))
  let d = ''
  for (let c = 1; c < cols; c++) d += `M${n(x + len * c / cols)} ${n(y)}v${n(ph)}`
  for (let r = 1; r < rows; r++) d += `M${n(x)} ${n(y + ph * r / rows)}h${n(len)}`
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(len)}" height="${n(ph)}" rx="${n(Math.min(len, ph) * 0.04)}" fill="${PANEL}"/><path d="${d}" stroke="${LINE}" stroke-width="${n(sw)}"/>`
}

function bodyShape(kind: BodyKind, x: number, y: number, w: number, h: number, sw: number, flat: boolean) {
  extend(x, y, x + w, y + h)
  const stroke = `stroke="${LINE}" stroke-width="${n(sw)}" fill="none"`
  const fill = `fill="${BODY}"`
  switch (kind) {
    case 'cyl': {
      const e = Math.min(w * 0.14, h * 0.3)
      return `<path d="M${n(x)} ${n(y + e)}A${n(w / 2)} ${n(e)} 0 0 1 ${n(x + w)} ${n(y + e)}V${n(y + h - e)}A${n(w / 2)} ${n(e)} 0 0 1 ${n(x)} ${n(y + h - e)}Z" ${fill}/><path d="M${n(x)} ${n(y + e)}A${n(w / 2)} ${n(e)} 0 0 0 ${n(x + w)} ${n(y + e)}" ${stroke}/>`
    }
    case 'hex': case 'oct': {
      const facets = kind === 'hex' ? [0.25, 0.75] : [0.15, 0.5, 0.85]
      const cut = Math.min(w * 0.12, h * 0.25)
      const edges = facets.map((f) => `M${n(x + w * f)} ${n(y + cut)}V${n(y + h)}`).join('')
      return `<path d="M${n(x)} ${n(y + cut)}L${n(x + w * 0.25)} ${n(y)}H${n(x + w * 0.75)}L${n(x + w)} ${n(y + cut)}V${n(y + h)}H${n(x)}Z" ${fill}/><path d="${edges}M${n(x)} ${n(y + cut)}H${n(x + w)}" ${stroke}/>`
    }
    case 'sphere':
      return `<circle cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" r="${n(w / 2)}" ${fill}/><ellipse cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" rx="${n(w / 2)}" ry="${n(w * 0.14)}" ${stroke}/>`
    case 'cone': return `<path d="M${n(x + w / 2)} ${n(y)}L${n(x + w)} ${n(y + h)}H${n(x)}Z" ${fill}/>`
    case 'trunc': return `<path d="M${n(x + w * 0.28)} ${n(y)}H${n(x + w * 0.72)}L${n(x + w)} ${n(y + h)}H${n(x)}Z" ${fill}/>`
    case 'para': return `<path d="M${n(x)} ${n(y)}Q${n(x + w / 2)} ${n(y + h * 2)} ${n(x + w)} ${n(y)}Z" ${fill}/>`
    case 'poly':
      return `<path d="M${n(x + w * 0.3)} ${n(y)}H${n(x + w * 0.7)}L${n(x + w)} ${n(y + h * 0.35)}V${n(y + h * 0.65)}L${n(x + w * 0.7)} ${n(y + h)}H${n(x + w * 0.3)}L${n(x)} ${n(y + h * 0.65)}V${n(y + h * 0.35)}Z" ${fill}/><path d="M${n(x + w * 0.3)} ${n(y)}V${n(y + h)}M${n(x + w * 0.7)} ${n(y)}V${n(y + h)}" ${stroke}/>`
    default: {
      const r = Math.min(w, h) * 0.06
      if (flat) return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" ${fill}/><path d="M${n(x + w * 0.2)} ${n(y + h * 0.08)}h${n(w * 0.6)}v${n(h * 0.4)}h${n(-w * 0.6)}ZM${n(x + w * 0.2)} ${n(y + h * 0.52)}h${n(w * 0.6)}v${n(h * 0.4)}h${n(-w * 0.6)}Z" ${stroke}/>`
      const t = Math.min(h * 0.18, w * 0.18)
      return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" ${fill}/>${h > w * 0.25 ? `<path d="M${n(x)} ${n(y + t)}H${n(x + w)}" ${stroke}/>` : ''}`
    }
  }
}

// JWST: a tennis-court sunshield (five layers, seen edge-on), the bus below it, and the
// 18-segment gold mirror standing above it, seen face-on. Sizes from the span (21.2 m) and NASA's 6.5 m mirror.
function drawSunshieldTelescope(dims: ShapeDimensions) {
  const out: string[] = []
  const W = dims.span ?? 21
  const sw = W * 0.004
  // Sunshield layers, spreading apart towards the ends.
  for (let i = 0; i < 5; i++) {
    const half = W / 2 * (1 - i * 0.05), y = -i * W * 0.012
    out.push(`<path d="M${n(-half)} ${n(y + W * 0.006)}L0 ${n(y - W * 0.004)}L${n(half)} ${n(y + W * 0.006)}" fill="none" stroke="${PANEL}" stroke-width="${n(W * 0.006)}" stroke-linejoin="round"/>`)
  }
  extend(-W / 2, -W * 0.06, W / 2, W * 0.01)
  // Bus under the shield.
  const bw = Math.min(dims.width ?? 4.5, W * 0.25), bh = bw * 0.5
  out.push(`<rect x="${n(-bw / 2)}" y="${n(W * 0.012)}" width="${n(bw)}" height="${n(bh)}" rx="${n(bh * 0.08)}" fill="${BODY}"/>`)
  extend(-bw / 2, W * 0.012, bw / 2, W * 0.012 + bh)
  // Mirror: a hexagon of hexagons, on a short tower above the shield.
  const r = Math.min(3.3, W * 0.16), cy = -W * 0.06 - r * 1.35
  out.push(line(0, -W * 0.05, 0, cy + r, BODY, sw * 3))
  const hex = (cx: number, cyy: number, rr: number) => Array.from({ length: 6 }, (_, k) => {
    const a = Math.PI / 6 + k * Math.PI / 3
    return `${n(cx + rr * Math.cos(a))},${n(cyy + rr * Math.sin(a))}`
  }).join(' ')
  const seg = r / 3.5
  const centres: [number, number][] = []
  for (let q = -2; q <= 2; q++) for (let rr = -2; rr <= 2; rr++) {
    const t = -q - rr
    if (Math.max(Math.abs(q), Math.abs(rr), Math.abs(t)) > 2 || (q === 0 && rr === 0)) continue
    centres.push([seg * Math.sqrt(3) * (q + rr / 2), seg * 1.5 * rr])
  }
  for (const [x, y] of centres) out.push(`<polygon points="${hex(x, cy + y, seg * 0.96)}" fill="${BODY}" stroke="${LINE}" stroke-width="${n(sw * 0.8)}"/>`)
  extend(-r * 1.3, cy - r * 1.3, r * 1.3, cy + r * 1.3)
  // Secondary-mirror struts meeting in front of the mirror.
  const tip = cy
  for (const a of [-Math.PI / 2, Math.PI / 6, Math.PI * 5 / 6]) out.push(line(r * 0.95 * Math.cos(a), cy + r * 0.95 * Math.sin(a), 0, tip, LINE, sw * 1.2))
  out.push(circle(0, tip, seg * 0.35, BODY))
  return out.join('')
}

// "Irr" carries no geometry, so this draws a generic station (truss, modules, panel pairs) at its real size.
function drawStation(dims: ShapeDimensions) {
  const out: string[] = []
  const W = dims.span ?? Math.max(dims.width ?? 20, dims.depth ?? 20)
  const H = Math.min(dims.height ?? W * 0.3, W * 0.6)
  const sw = W * 0.004, truss = W * 0.03
  extend(-W / 2, -H / 2, W / 2, H / 2)
  out.push(`<rect x="${n(-W / 2)}" y="${n(-truss / 2)}" width="${n(W)}" height="${n(truss)}" fill="${BODY}"/>`)
  const pl = W * 0.17, ph = Math.max(H * 0.42, W * 0.1)
  for (const cx of [-W / 2 + pl / 2 + W * 0.02, -W / 2 + pl * 1.5 + W * 0.05, W / 2 - pl * 1.5 - W * 0.05, W / 2 - pl / 2 - W * 0.02]) {
    out.push(panel(cx - pl * 0.14, -truss / 2 - ph, pl * 0.28, ph * 0.98, sw))
    out.push(panel(cx - pl * 0.14, truss / 2 + ph * 0.02, pl * 0.28, ph * 0.98, sw))
  }
  const md = H * 0.22, ml = W * 0.32
  out.push(`<rect x="${n(-ml / 2)}" y="${n(-md / 2)}" width="${n(ml)}" height="${n(md)}" rx="${n(md / 2)}" fill="${BODY}"/>`)
  out.push(`<rect x="${n(-md / 2)}" y="${n(-H / 2 + md * 0.2)}" width="${n(md)}" height="${n(H - md * 0.4)}" rx="${n(md / 2)}" fill="${BODY}"/>`)
  out.push(`<path d="M${n(-ml / 4)} ${n(-md / 2)}v${n(md)}M${n(ml / 4)} ${n(-md / 2)}v${n(md)}M${n(-md / 2)} ${n(-H / 4)}h${n(md)}M${n(-md / 2)} ${n(H / 4)}h${n(md)}" stroke="${LINE}" stroke-width="${n(sw * 1.5)}"/>`)
  return out.join('')
}

// A large flat antenna array seen face-on (AST SpaceMobile's BlueBirds), with the small bus peeking
// out from behind it. The array is square, its side taken from ESA's span when there is one.
function drawFlatArray(dims: ShapeDimensions) {
  const side = dims.span ? dims.span * 0.9 : 8
  const sw = side * 0.004, b = Math.max(dims.width ?? 1, side * 0.12)
  const out: string[] = []
  out.push(`<rect x="${n(side * 0.18)}" y="${n(-side / 2 - b * 0.55)}" width="${n(b)}" height="${n(b)}" rx="${n(b * 0.08)}" fill="${BODY}"/>`)
  extend(side * 0.18, -side / 2 - b * 0.55)
  extend(-side / 2, -side / 2, side / 2, side / 2)
  const cells = 8
  let d = ''
  for (let i = 1; i < cells; i++) d += `M${n(-side / 2 + side * i / cells)} ${n(-side / 2)}v${n(side)}M${n(-side / 2)} ${n(-side / 2 + side * i / cells)}h${n(side)}`
  out.push(`<rect x="${n(-side / 2)}" y="${n(-side / 2)}" width="${n(side)}" height="${n(side)}" rx="${n(side * 0.01)}" fill="${PANEL}"/><path d="${d}" stroke="${LINE}" stroke-width="${n(sw)}"/>`)
  return out.join('')
}
