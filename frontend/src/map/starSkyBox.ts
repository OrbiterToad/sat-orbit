import * as Cesium from 'cesium'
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
// A cube face spans 90°, so the 2048 px set gives ~23 px per degree. With Cesium's 60° field of
// view that matches a map about 1365 device pixels wide; the sharp set only shows on wider maps.
const SHARP_MIN_CANVAS_PX = 1700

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

// Cesium draws the sky box as a cube at the camera's far distance. The app pushes that out to
// 5e14 m so Voyager stays in view, and at that scale the cube's clipped triangles lose precision:
// stars come out smeared and shifted by several degrees. This vertex shader draws the cube as
// pure directions on the far plane instead (the usual "infinite sky box"), which is exact at any
// far distance. Same TEME orientation and texture lookup as Cesium's own shader.
const SKY_BOX_VS = `
in vec3 position;
out vec3 v_texCoord;

void main()
{
    vec3 p = czm_viewRotation * (czm_temeToPseudoFixed * position);
    vec4 clip = czm_projection * vec4(p, 0.0);
    gl_Position = vec4(clip.xy, clip.w * 0.999999, clip.w);
    v_texCoord = position.xyz;
}
`

type ShaderProgramLike = { fragmentShaderSource: unknown; destroy?: () => void }
type ShaderProgramStatic = { fromCache(options: Record<string, unknown>): ShaderProgramLike }
type SkyBoxCommand = { shaderProgram?: ShaderProgramLike }
type SkyBoxInternals = {
  update(frameState: { context: unknown }, useHdr: boolean): SkyBoxCommand | undefined
  _panorama?: { _attributeLocations?: unknown }
}

/** Swaps Cesium's sky box vertex shader for {@link SKY_BOX_VS}; leaves Cesium's shader if its internals change. */
function useDirectionalSkyBoxShader(skyBox: SkyBox) {
  const ShaderProgram = (Cesium as unknown as { ShaderProgram?: ShaderProgramStatic }).ShaderProgram
  const internals = skyBox as unknown as SkyBoxInternals
  if (!ShaderProgram || typeof internals.update !== 'function') return
  const update = internals.update.bind(skyBox)
  let patched: ShaderProgramLike | undefined
  internals.update = (frameState, useHdr) => {
    const command = update(frameState, useHdr)
    const program = command?.shaderProgram
    if (!command || !program || program === patched) return command
    const attributeLocations = internals._panorama?._attributeLocations
    if (!attributeLocations || !program.fragmentShaderSource) return command
    try {
      patched = ShaderProgram.fromCache({
        context: frameState.context, vertexShaderSource: SKY_BOX_VS,
        fragmentShaderSource: program.fragmentShaderSource, attributeLocations,
      })
      command.shaderProgram = patched
      program.destroy?.()
    } catch {
      internals.update = update
    }
    return command
  }
}

/** Installs the star skybox on the scene and returns a cleanup function. */
export function installStarSkyBox(scene: Scene): () => void {
  const skyBox = new SkyBox({ sources: toSources(STANDARD) })
  useDirectionalSkyBoxShader(skyBox)
  scene.skyBox = skyBox
  if (!canUseSharpStars(scene)) return () => {}

  let cancelled = false
  let started = false
  let idleHandle: number | undefined
  // Small maps (most laptop and 1080p windows) can't show more than the standard set, so the 4.9 MB
  // download waits until the map is wide enough in device pixels, if it ever is.
  const wideEnough = () => Math.max(scene.canvas.width, scene.canvas.height) >= SHARP_MIN_CANVAS_PX
  const tryUpgrade = () => {
    if (started || cancelled || !wideEnough()) return
    started = true
    window.removeEventListener('resize', onResize)
    const start = () => { void upgrade() }
    if ('requestIdleCallback' in window) idleHandle = window.requestIdleCallback(start, { timeout: 5000 })
    else start()
  }
  let resizeTimer: number | undefined
  const onResize = () => {
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(tryUpgrade, 1000)
  }
  window.addEventListener('resize', onResize)
  const timer = window.setTimeout(tryUpgrade, UPGRADE_DELAY_MS)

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
    window.clearTimeout(resizeTimer)
    window.removeEventListener('resize', onResize)
    if (idleHandle !== undefined) window.cancelIdleCallback(idleHandle)
  }
}
