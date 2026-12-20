import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { drawShape, shapeOverride, type CrossSection, type ShapeDimensions } from './shapeDrawing'
import { nasaModelFor } from './nasaModels'
import { familyShape, type SpacecraftBuild } from './families'
import './shape.css'

const ModelViewer = lazy(() => import('./ModelViewer'))
const SCALE_STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100]

/** Picture of the spacecraft in the Mission and spacecraft card: a drawing from ESA's shape code, or NASA's 3D model. */
export function SpacecraftShape({ shape: esaShape, dimensions: esaDimensions, crossSection, noradId, name, catalogueName, build, mission }: {
  shape: string | null; dimensions?: ShapeDimensions; crossSection?: CrossSection | null; noradId: number | null; name: string
  /** The catalogue's name, used to match family templates (ESA's own name is often missing for new craft). */
  catalogueName?: string | null
  /** Platform and sizes from GCAT/Wikidata, and ESA's mission, for platform templates. */
  build?: SpacecraftBuild | null; mission?: string | null
}) {
  const model = nasaModelFor(noradId, build?.bus)
  const family = useMemo(() => shapeOverride(noradId) ? null : familyShape(catalogueName ?? name, esaShape, esaDimensions, build, mission),
    [noradId, catalogueName, name, esaShape, esaDimensions, build, mission])
  const shape = family?.code ?? esaShape
  const dimensions = family ? family.dims : esaDimensions
  // The real model is the truer picture, so it opens first where NASA has one; the drawing stays a tab away.
  const [view, setView] = useState<'drawing' | 'model'>(model ? 'model' : 'drawing')
  if (!shape && !model) return null
  const showModel = model && (view === 'model' || !shape)
  return <div className="metadata-wide shape-figure">
    {model && shape && <div className="shape-tabs" role="tablist" aria-label="Spacecraft picture">
      <button type="button" role="tab" aria-selected={view === 'model'} onClick={() => setView('model')}>3D model</button>
      <button type="button" role="tab" aria-selected={view === 'drawing'} onClick={() => setView('drawing')}>Drawing</button>
    </div>}
    {showModel ? <>
      <Suspense fallback={<div className="shape-model"><span className="shape-model-status" role="status">Loading 3D model…</span></div>}>
        <ModelViewer url={model.url} label={name} page={model.page} ownColours={model.ownColours} platform={model.platform}/>
      </Suspense>
    </> : shape && <ShapeDrawing shape={shapeOverride(noradId) ?? shape} corrected={Boolean(shapeOverride(noradId))} familyNote={family?.why}
      dimensions={dimensions} crossSection={family ? null : crossSection} name={name}/>}
  </div>
}

function ShapeDrawing({ shape, corrected, familyNote, dimensions, crossSection, name }: {
  shape: string; corrected: boolean; familyNote?: string; dimensions?: ShapeDimensions; crossSection?: CrossSection | null; name: string
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [scale, setScale] = useState<{ px: number; metres: number } | null>(null)
  const hasSize = Boolean(dimensions && Object.values(dimensions).some((value) => value != null))
  const drawing = useMemo(() => drawShape(shape, dimensions, crossSection ?? {}), [shape, dimensions, crossSection])

  const { box } = drawing
  const pad = Math.max(box.width, box.height) * 0.06
  const view = { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 }

  // Size the scale bar from the drawing's size on screen.
  useLayoutEffect(() => {
    const element = svg.current
    if (!element || !hasSize) return setScale(null)
    const measure = () => {
      const rect = element.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const pxPerMetre = Math.min(rect.width / view.width, rect.height / view.height)
      const metres = SCALE_STEPS.find((step) => step * pxPerMetre >= 28) ?? SCALE_STEPS[SCALE_STEPS.length - 1]
      setScale({ px: metres * pxPerMetre, metres })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [view.width, view.height, hasSize])

  const note = familyNote ? `Approximate drawing${hasSize ? ' to scale' : ''}. ${familyNote}`
    : corrected ? 'Approximate drawing to scale. ESA’s shape code can’t describe this craft, so it is drawn from NASA’s design'
    : drawing.irregular ? 'Irregular shape: a generic station at its real overall size'
    : hasSize ? 'Approximate drawing from ESA’s shape code, to scale' : 'Approximate drawing from ESA’s shape code (no sizes from ESA)'
  return <>
    <div className="shape-drawing">
      <svg ref={svg} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} role="img" aria-label={`Drawing of ${name}`} preserveAspectRatio="xMidYMid meet"
        dangerouslySetInnerHTML={{ __html: drawing.markup }}/>
      {scale && <span className="shape-scale" aria-hidden="true"><i style={{ width: `${scale.px}px` }}/>{scale.metres} m</span>}
    </div>
    <p className="shape-note">{note}</p>
  </>
}
