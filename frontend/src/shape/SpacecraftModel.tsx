import { nasaModelFor } from './nasaModels'
import { LazyModelViewer } from './LazyModelViewer'
import './shape.css'

/** NASA's 3D model in the Mission and spacecraft card. Nothing is shown for a craft without one. */
export function SpacecraftModel({ noradId, bus, name }: { noradId: number | null; bus?: string | null; name: string }) {
  const model = nasaModelFor(noradId, bus)
  if (!model) return null
  return <div className="metadata-wide shape-figure">
    <LazyModelViewer url={model.url} label={name} page={model.page} ownColours={model.ownColours} stray={model.stray} platform={model.platform}/>
  </div>
}
