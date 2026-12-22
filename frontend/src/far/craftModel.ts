import {
  Cartesian3, Color, CustomShader, LightingModel, Matrix3, Matrix4, Model, UniformType, type Scene,
} from 'cesium'
import type { NasaModel } from '../shape/nasaModels'
import { isSolarCell, shouldRecolour } from '../shape/modelColours'

type GltfMaterial = { name?: string; doubleSided?: boolean; [key: string]: unknown }
type Gltf = { materials?: GltfMaterial[]; meshes?: { primitives: { material?: number }[] }[] }

const JSON_CHUNK = 0x4e4f534a

function themeColour(name: string, fallback: string) {
  const css = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const color = Color.fromCssColorString(css || fallback) ?? Color.fromCssColorString(fallback)
  // glTF colours are linear.
  return [color.red ** 2.2, color.green ** 2.2, color.blue ** 2.2, 1]
}

/**
 * Repaints a binary glTF in the site's body and panel colours, like the details panel's viewer: many NASA files
 * come without their textures. Files with their own colours only get their back faces drawn.
 */
function repaint(file: ArrayBuffer, ownColours: boolean) {
  const view = new DataView(file)
  const length = view.getUint32(12, true)
  if (view.getUint32(16, true) !== JSON_CHUNK) return new Uint8Array(file)
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, length))) as Gltf
  const materials = gltf.materials ??= []
  if (shouldRecolour(materials.map((material) => material.name ?? ''), ownColours)) {
    const flat = (name: string, color: number[]): GltfMaterial =>
      ({ name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: 0, roughnessFactor: 1 } })
    const body = themeColour('--shape-body', '#e2b867')
    const panel = themeColour('--shape-panel', '#5b84f0')
    gltf.materials = materials.map(({ name = '' }) => flat(name, isSolarCell(name) ? panel : body))
    // Parts without a material take the body colour too.
    const plain = gltf.materials.push(flat('', body)) - 1
    for (const mesh of gltf.meshes ?? []) for (const part of mesh.primitives) part.material ??= plain
  } else for (const material of materials) material.doubleSided = true

  const json = new TextEncoder().encode(JSON.stringify(gltf))
  const padded = Math.ceil(json.length / 4) * 4
  const rest = new Uint8Array(file, 20 + length)
  const result = new Uint8Array(20 + padded + rest.length)
  result.set(new Uint8Array(file, 0, 12))
  result.fill(0x20, 20, 20 + padded)
  result.set(json, 20)
  result.set(rest, 20 + padded)
  const header = new DataView(result.buffer)
  header.setUint32(8, result.length, true)
  header.setUint32(12, padded, true)
  header.setUint32(16, JSON_CHUNK, true)
  return result
}

const scratchScale = new Matrix4()
const scratchCenter = new Matrix4()

/** One spacecraft's NASA model in the globe's scene, lit from the Sun's real direction. */
export class CraftModel {
  private model: Model | null = null
  private center = new Cartesian3()
  private radius = 1
  private destroyed = false
  private readonly shader = new CustomShader({
    lightingModel: LightingModel.UNLIT,
    uniforms: { u_sunWC: { type: UniformType.VEC3, value: new Cartesian3(1, 0, 0) } },
    // Flat faces from the surface itself, since many files have no usable normals. A little light reaches the night side.
    fragmentShaderText: `
      void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
        vec3 position = fsInput.attributes.positionEC;
        vec3 normal = normalize(cross(dFdx(position), dFdy(position)));
        float sun = max(dot(normal, normalize(czm_viewRotation * u_sunWC)), 0.0);
        float fill = 0.5 + 0.5 * max(dot(normal, normalize(-position)), 0.0);
        material.diffuse *= 0.5 * fill + 0.75 * sun;
      }`,
  })

  constructor(private readonly scene: Scene, source: NasaModel) {
    void this.load(source)
  }

  private async load(source: NasaModel) {
    try {
      const response = await fetch(source.url)
      if (!response.ok) return
      const file = repaint(await response.arrayBuffer(), source.ownColours)
      if (this.destroyed) return
      const model = await Model.fromGltfAsync({
        url: file as unknown as string, customShader: this.shader, allowPicking: false, show: false,
      })
      if (this.destroyed || this.scene.isDestroyed()) return void model.destroy()
      this.scene.primitives.add(model)
      model.readyEvent.addEventListener(() => {
        this.center = Cartesian3.clone(model.boundingSphere.center)
        this.radius = model.boundingSphere.radius || 1
        this.model = model
        this.scene.requestRender()
      })
    } catch {
      // The craft keeps its icon when the model can't be loaded.
    }
  }

  get ready() {
    return Boolean(this.model)
  }

  /** Draws the model `radius` metres big at `position` (world), turned by `rotation`, lit from `sun`. */
  place(position: Cartesian3, rotation: Matrix3, radius: number, sun: Cartesian3) {
    if (!this.model) return
    this.shader.setUniform('u_sunWC', sun)
    const matrix = Matrix4.fromRotationTranslation(rotation, position, this.model.modelMatrix)
    Matrix4.multiply(matrix, Matrix4.fromUniformScale(radius / this.radius, scratchScale), matrix)
    Matrix4.multiply(matrix, Matrix4.fromTranslation(Cartesian3.negate(this.center, new Cartesian3()), scratchCenter), matrix)
    this.model.show = true
  }

  hide() {
    if (this.model) this.model.show = false
  }

  destroy() {
    this.destroyed = true
    if (this.model && !this.scene.isDestroyed()) this.scene.primitives.remove(this.model)
    this.model = null
  }
}
