import { Globe2 } from 'lucide-react'
import { SatelliteImage } from '../SatelliteImage'
import { StatusMessage } from '../SpacecraftInfo'
import type { SatelliteImageState } from '../data/useSatelliteImages'

const MODEL_HEADINGS = { model: 'Same model', platform: 'Same platform', rocket: 'The rocket', station: 'The whole station' }

/** The Images tab: spacecraft photos and mission imagery, loaded on request. */
export function ImagesTab({ images, helpText, available = true, photosTitle = 'Spacecraft photos', missionImagery = true }: {
  images: SatelliteImageState
  helpText: string
  /** Views with nothing to photograph (a Lagrange or Sun-centred overview) show only the help text. */
  available?: boolean
  photosTitle?: string
  /** Planets and moons have no satellite or mission imagery section. */
  missionImagery?: boolean
}) {
  const { satelliteImages, imagesLoading, imagesRequested, imagesError, loadImages } = images
  const model = satelliteImages?.model_photos
  const photos = satelliteImages?.spacecraft_photos.results ?? []
  return <section className="tle-card imagery-card">
    <div className="tle-heading"><span><Globe2 size={13}/> Images</span><span className="data-source-tag">NASA · Wikimedia</span></div>
    <p className="images-help">{helpText}</p>
    {available && <button className="load-images-button" onClick={loadImages} disabled={imagesLoading}><Globe2 size={14}/>{imagesLoading ? 'Loading images…' : imagesRequested ? 'Reload images' : 'Load images'}</button>}
    {available && imagesRequested && <div className="image-results">
      <div className="image-result">
        <strong>{photosTitle}</strong>
        <StatusMessage message={imagesLoading ? 'Searching NASA and Wikimedia Commons…' : imagesError || (photos.length ? '' : model ? 'No photos of this exact one were found. See similar ones below.' : satelliteImages?.spacecraft_photos.message || '')} error={Boolean(imagesError)}/>
        {photos.map((photo) => <SatelliteImage key={photo.image_url} image={photo}/>)}
      </div>
      {model && <div className="image-result">
        <strong>{MODEL_HEADINGS[model.kind]}: {model.label}</strong>
        <p className="mission-image-note">{model.note}</p>
        {model.results.map((photo) => <SatelliteImage key={photo.image_url} image={photo}/>)}
      </div>}
      {missionImagery && <div className="image-result">
        <strong>Satellite and mission imagery</strong>
        {satelliteImages?.satellite_imagery.direct_products.length ? satelliteImages.satellite_imagery.direct_products.map((product) =>
          <SatelliteImage key={product.image_url} image={product}/>) : <>
          <p className="mission-image-note">{satelliteImages?.satellite_imagery.message || satelliteImages?.satellite_imagery.fallback_message}</p>
          {satelliteImages?.satellite_imagery.mission_fallback.length ? <>
            <div className="mission-fallback-label">Mission-related images · Capture source unverified</div>
            {satelliteImages.satellite_imagery.mission_fallback.map((photo) => <SatelliteImage key={photo.image_url} image={photo}/>)}
          </> : <StatusMessage message={imagesLoading ? 'Checking direct and mission imagery…' : satelliteImages?.satellite_imagery.fallback_message || 'No direct or mission-related imagery was found.'} error={Boolean(imagesError)}/>}
        </>}
      </div>}
    </div>}
  </section>
}
