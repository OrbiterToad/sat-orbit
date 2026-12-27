import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { isSolarCell, shouldRecolour } from './modelColours'

/** Reads a theme colour (a CSS variable) so the model matches the theme. */
function themeColour(element: Element, name: string, fallback: string) {
  return new THREE.Color(getComputedStyle(element).getPropertyValue(name).trim() || fallback)
}

/**
 * Shows a NASA glTF model, recoloured flat in the theme's body and panel colours (the original
 * textures are often missing from the files). Drag to turn it; it turns slowly on its own until touched.
 * Loaded on demand (see LazyModelViewer), so three.js stays out of the first page load.
 */
export default function ModelViewer({ url, label, page, ownColours = false, stray, platform }: { url: string; label: string; page: string; ownColours?: boolean; stray?: RegExp; platform?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [recoloured, setRecoloured] = useState(true)

  useEffect(() => {
    const element = host.current
    if (!element) return
    setStatus('loading')
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      // No WebGL. Thrown from an effect, this would take the whole page down.
      setStatus('error')
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    element.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 2.2))
    const sun = new THREE.DirectionalLight(0xffffff, 2.4)
    sun.position.set(3, 4, 5)
    scene.add(sun)
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 1000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.enablePan = false
    controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    controls.autoRotateSpeed = 1.2
    const stopSpin = () => { controls.autoRotate = false }
    renderer.domElement.addEventListener('pointerdown', stopSpin)
    // The arrow keys turn the model and plus and minus zoom, as dragging and scrolling do.
    const turn = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const offset = new THREE.Spherical().setFromVector3(camera.position)
      switch (event.key) {
        case 'ArrowLeft': offset.theta -= 0.2; break
        case 'ArrowRight': offset.theta += 0.2; break
        case 'ArrowUp': offset.phi -= 0.2; break
        case 'ArrowDown': offset.phi += 0.2; break
        case '+': case '=': offset.radius = Math.max(controls.minDistance, offset.radius / 1.15); break
        case '-': offset.radius = Math.min(controls.maxDistance, offset.radius * 1.15); break
        default: return
      }
      event.preventDefault()
      stopSpin()
      camera.position.setFromSpherical(offset.makeSafe())
    }
    element.addEventListener('keydown', turn)

    const resize = () => {
      const { width, height } = element.getBoundingClientRect()
      if (!width || !height) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()

    let frame = 0
    let disposed = false
    const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`)
    const loader = new GLTFLoader().setDRACOLoader(draco)
    loader.load(url, (gltf) => {
      if (disposed) return
      const model = gltf.scene
      if (stray) for (const part of [...model.children, ...model.children.flatMap((child) => child.children)]) if (stray.test(part.name)) part.removeFromParent()
      const body = themeColour(element, '--shape-body', '#e2b867')
      const panel = themeColour(element, '--shape-panel', '#5b84f0')
      const materials: THREE.Material[] = []
      model.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (mesh.isMesh) materials.push(...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]))
      })
      const flatBody = new THREE.MeshLambertMaterial({ color: body, flatShading: true })
      const flatPanel = new THREE.MeshLambertMaterial({ color: panel, flatShading: true, side: THREE.DoubleSide })
      const recolour = shouldRecolour(materials.map((material) => material.name), ownColours)
      // Files with no named cells (Hubble, ISS) keep their own colours and textures, lit the same flat way.
      const keep = (material: THREE.Material) => {
        const source = material as THREE.MeshStandardMaterial
        return new THREE.MeshLambertMaterial({ color: source.color ?? 0xffffff, map: source.map ?? null, flatShading: true, side: THREE.DoubleSide })
      }
      model.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (!mesh.isMesh) return
        const swap = (material: THREE.Material) => {
          const next = recolour ? (isSolarCell(material.name) ? flatPanel : flatBody) : keep(material)
          material.dispose()
          return next
        }
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material)
      })
      const box = new THREE.Box3().setFromObject(model)
      const extent = box.getSize(new THREE.Vector3())
      const size = extent.length() || 1
      model.position.sub(box.getCenter(new THREE.Vector3()))
      scene.add(model)
      camera.near = size / 100
      camera.far = size * 20
      // Back off far enough that a tall model (Pioneer's long boom) fits the short panel too.
      const fitTall = (extent.y / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * 1.2 + size * 0.25
      camera.position.set(0.8, 0.4, 1.15).normalize().multiplyScalar(Math.max(size * 1.47, fitTall))
      camera.updateProjectionMatrix()
      controls.minDistance = size * 0.4
      controls.maxDistance = Math.max(size * 4, fitTall * 2)
      dirty = true
      setRecoloured(recolour)
      setStatus('ready')
    }, undefined, () => { if (!disposed) setStatus('error') })

    // Renders only when something moved; the slow spin stops after 20 s to spare phone batteries.
    let dirty = true
    const markDirty = () => { dirty = true }
    const observerDirty = new ResizeObserver(markDirty)
    observerDirty.observe(element)
    const spinUntil = performance.now() + 20000
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (controls.autoRotate && now > spinUntil) controls.autoRotate = false
      if (controls.update() || dirty) { renderer.render(scene, camera); dirty = false }
    }
    controls.addEventListener('change', markDirty)
    frame = requestAnimationFrame(tick)

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      observerDirty.disconnect()
      controls.removeEventListener('change', markDirty)
      renderer.domElement.removeEventListener('pointerdown', stopSpin)
      element.removeEventListener('keydown', turn)
      controls.dispose()
      draco.dispose()
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.geometry.dispose()
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose()
      })
      renderer.dispose()
      // Browsers allow only so many live WebGL contexts (about 16, or 8 on Android) and then drop the oldest: the globe's.
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [url, ownColours, stray])

  return <>
    <div className="shape-model" ref={host} role="application" tabIndex={0} aria-label={`3D model of ${label}. Drag it or use the arrow keys to turn it.`}>
      {status !== 'ready' && <span className="shape-model-status" role="status">{status === 'error' ? 'The 3D model could not be loaded.' : 'Loading 3D model…'}</span>}
    </div>
    <p className="shape-note">{platform ? `Model of its ${platform} platform, not this exact satellite: ` : 'Model: '}<a href={page} target="_blank" rel="noreferrer">NASA 3D Resources</a>{recoloured ? ', in site colours' : ''} · drag to turn</p>
  </>
}
