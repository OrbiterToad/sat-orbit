import { Resource, SkyBox, type Scene } from 'cesium'

// Star background from NASA SVS Deep Star Maps 2020 (https://svs.gsfc.nasa.gov/4851).
// The 2048 px faces load with the globe. On desktop the 4096 px faces (cut from the 16K map)
// load in the background once the page is idle and replace them without a visible swap.
const FACES = ['px', 'mx', 'py', 'my', 'pz', 'mz'] as const
type Face = (typeof FACES)[number]
const CESIUM_FACE: Record<Face, 'positiveX' | 'negativeX' | 'positiveY' | 'negativeY' | 'positiveZ' | 'negativeZ'> = {
  px: 'positiveX', mx: 'negativeX', py: 'positiveY', my: 'negativeY', pz: 'positiveZ', mz: 'negativeZ',
}

const STANDARD: Record<Face, string> = {
  px: new URL('../assets/skybox/px.webp', import.meta.url).href,
  mx: new URL('../assets/skybox/mx.webp', import.meta.url).href,
  py: new URL('../assets/skybox/py.webp', import.meta.url).href,
  my: new URL('../assets/skybox/my.webp', import.meta.url).href,
  pz: new URL('../assets/skybox/pz.webp', import.meta.url).href,
  mz: new URL('../assets/skybox/mz.webp', import.meta.url).href,
}

const SHARP: Record<Face, string> = {
  px: new URL('../assets/skybox/4k/px.webp', import.meta.url).href,
  mx: new URL('../assets/skybox/4k/mx.webp', import.meta.url).href,
  py: new URL('../assets/skybox/4k/py.webp', import.meta.url).href,
  my: new URL('../assets/skybox/4k/my.webp', import.meta.url).href,
  pz: new URL('../assets/skybox/4k/pz.webp', import.meta.url).href,
  mz: new URL('../assets/skybox/4k/mz.webp', import.meta.url).href,
}

const SHARP_SIZE = 4096
const UPGRADE_DELAY_MS = 2500

function toSources(urls: Record<Face, string>) {
  return Object.fromEntries(FACES.map((face) => [CESIUM_FACE[face], urls[face]])) as Record<(typeof CESIUM_FACE)[Face], string>
}

// Phones and tablets keep the 2048 px set: the sharp set needs ~400 MB of GPU memory
// and a 4.9 MB download, and small screens can't show the extra detail anyway.
function canUseSharpStars(scene: Scene) {
  if (scene.maximumCubeMapSize < SHARP_SIZE) return false
  if (!window.matchMedia('(pointer: fine)').matches) return false
  if (Math.min(window.screen.width, window.screen.height) < 700) return false
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return !connection?.saveData
}

/** Installs the star skybox on the scene and returns a cleanup function. */
export function installStarSkyBox(scene: Scene): () => void {
  const skyBox = new SkyBox({ sources: toSources(STANDARD) })
  scene.skyBox = skyBox
  if (!canUseSharpStars(scene)) return () => {}

  let cancelled = false
  let idleHandle: number | undefined
  const timer = window.setTimeout(() => {
    const start = () => { void upgrade() }
    if ('requestIdleCallback' in window) idleHandle = window.requestIdleCallback(start, { timeout: 5000 })
    else start()
  }, UPGRADE_DELAY_MS)

  async function upgrade() {
    try {
      // Same options Cesium uses when it loads a cube map from URLs, so the faces line up.
      const images = await Promise.all(FACES.map((face) => new Resource({ url: SHARP[face] }).fetchImage({ flipY: true, preferImageBitmap: true })))
      if (cancelled || skyBox.isDestroyed() || scene.skyBox !== skyBox) return
      skyBox.sources = Object.fromEntries(FACES.map((face, index) => [CESIUM_FACE[face], images[index]]))
      scene.requestRender()
    } catch {
      // Keep the standard stars if the sharp set can't load.
    }
  }

  return () => {
    cancelled = true
    window.clearTimeout(timer)
    if (idleHandle !== undefined) window.cancelIdleCallback(idleHandle)
  }
}
