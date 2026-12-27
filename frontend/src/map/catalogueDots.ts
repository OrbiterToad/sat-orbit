import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import {
  Cartesian2, Cartesian3, Color, LabelCollection, LabelStyle, NearFarScalar, PointPrimitiveCollection, ScreenSpaceEventHandler,
  ScreenSpaceEventType, VerticalOrigin, type Label, type PointPrimitive,
} from 'cesium'
import { API } from '../api'
import type { FarTarget } from '../lagrange'
import { satelliteDisplayName, type Satellite } from '../satelliteSearch'
import { pickAround } from './sharpness'
import type { Globe } from './useGlobe'

/** Colour of the catalogue dots, shared with the map legend. */
export const catalogueDotColor = '#8fd0ff'

/** Above this simulation speed the dots would need new positions several times a second, so they hide. */
export const MAX_DOT_SPEED = 300

type PositionWindow = { start: number; step: number; ids: number[]; ecef: Float64Array[]; index: Map<number, number> }
type Response = { times: string[]; ids: number[]; ecef_km: number[][] }

const SAMPLES = 5
/** Sample spacing for a speed: 60 s at real time, longer when the clock runs fast, so one window lasts ≥ ~20 s on screen. */
const stepFor = (speed: number) => Math.min(600, Math.max(60, Math.round(speed * 5)))

/** Spherical interpolation between two Earth-fixed points (km), with the radius blended linearly. */
function interpolate(a: Float64Array, b: Float64Array, offset: number, t: number, result: Cartesian3) {
  const ax = a[offset], ay = a[offset + 1], az = a[offset + 2]
  const bx = b[offset], by = b[offset + 1], bz = b[offset + 2]
  const ra = Math.hypot(ax, ay, az), rb = Math.hypot(bx, by, bz)
  const cos = Math.min(1, Math.max(-1, (ax * bx + ay * by + az * bz) / (ra * rb)))
  const angle = Math.acos(cos)
  let wa = 1 - t, wb = t
  if (angle > 1e-6) {
    const sin = Math.sin(angle)
    wa = Math.sin((1 - t) * angle) / sin
    wb = Math.sin(t * angle) / sin
  }
  const radius = (ra + (rb - ra) * t) * 1000
  const x = (wa * ax) / ra + (wb * bx) / rb, y = (wa * ay) / ra + (wb * by) / rb, z = (wa * az) / ra + (wb * bz) / rb
  const norm = Math.hypot(x, y, z) || 1
  return Cartesian3.fromElements((x / norm) * radius, (y / norm) * radius, (z / norm) * radius, result)
}

type DotOptions = {
  /** NORAD ids of the Earth satellites the catalogue currently lists. */
  ids: number[]
  /** The catalogue, for naming a hovered dot. */
  satellites: Satellite[]
  show: boolean
  selectedId: number
  dataSource: string
  serverEpoch: number
  speed: number
  currentAnimationTimestamp: () => number
  farTargetRef: MutableRefObject<FarTarget | null>
}

/**
 * Draws every satellite in the catalogue's current filter as a small light dot that moves with the clock.
 * Positions for the whole catalogue come from one backend request with a few samples a minute or so apart;
 * the dots glide between them. Hovering a dot names it; `pick` finds the dot under a click or tap.
 */
export function useCatalogueDots(globe: Globe, options: DotOptions) {
  const { viewerRef, farCameraRef, lagrangeSceneRef, deepSceneRef, globeAttempt } = globe
  const { ids, satellites, show, selectedId, dataSource, serverEpoch, speed, currentAnimationTimestamp, farTargetRef } = options
  const names = useMemo(() => new Map(satellites.map((satellite) => [satellite.id, satelliteDisplayName(satellite)])), [satellites])
  const state = useRef({ ids, names, show, selectedId, speed })
  state.current = { ids, names, show, selectedId, speed }
  const idsKey = ids.join(',')
  const pickRef = useRef<(screen: Cartesian2) => number | null>(() => null)

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    const { scene } = viewer
    const points = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection
    const labels = scene.primitives.add(new LabelCollection()) as LabelCollection
    const color = Color.fromCssColorString(catalogueDotColor).withAlpha(0.45)
    const outline = Color.fromCssColorString('#071018').withAlpha(0.35)
    const scale = new NearFarScalar(2_000_000, 1.3, 60_000_000, 0.8)
    const hoverLabel: Label = labels.add({
      show: false, position: new Cartesian3(), text: '', font: '500 13px DM Sans, sans-serif', fillColor: Color.fromCssColorString('#e3eef9'),
      outlineColor: Color.fromCssColorString('#071018'), outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
      verticalOrigin: VerticalOrigin.BOTTOM, pixelOffset: new Cartesian2(0, -8),
    })
    const dots = new Map<number, PointPrimitive>()
    let current: PositionWindow | null = null
    let next: PositionWindow | null = null
    let loading: AbortController | null = null
    /** Whether the request in flight is the prefetch of the next window (which a time jump makes useless). */
    let loadingNext = false
    let retryAfter = 0
    let hoveredId: number | null = null
    let lastIdsKey = ''

    const syncDots = () => {
      const wanted = new Set(state.current.ids)
      for (const [id, point] of dots) if (!wanted.has(id)) { points.remove(point); dots.delete(id) }
      for (const id of wanted) {
        if (!dots.has(id)) dots.set(id, points.add({ id, pixelSize: 4, color, outlineColor: outline, outlineWidth: 1, scaleByDistance: scale, show: false }))
      }
    }

    const load = (start: number, step: number, isNext: boolean, assign: (window: PositionWindow) => void) => {
      if (loading || performance.now() < retryAfter) return
      const controller = new AbortController()
      loading = controller
      loadingNext = isNext
      const query = new URLSearchParams({ at: new Date(start).toISOString(), step_seconds: String(step), samples: String(SAMPLES), source: dataSource })
      fetch(`${API}/satellites/positions?${query}`, { signal: controller.signal })
        .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json() as Promise<Response> })
        .then((data) => {
          assign({
            start: Date.parse(data.times[0]), step: step * 1000, ids: data.ids,
            ecef: data.ecef_km.map((values) => Float64Array.from(values)),
            index: new Map(data.ids.map((id, position) => [id, position * 3])),
          })
          retryAfter = 0
        })
        .catch(() => { if (!controller.signal.aborted) retryAfter = performance.now() + 15_000 })
        .finally(() => { if (loading === controller) loading = null })
    }

    const scratch = new Cartesian3()
    const update = scene.preRender.addEventListener(() => {
      const { ids: wantedIds, show: wanted, selectedId: selected, speed: currentSpeed } = state.current
      const key = wantedIds.join(',')
      if (key !== lastIdsKey) { lastIdsKey = key; syncDots() }
      const far = Boolean(farTargetRef.current) || Boolean(farCameraRef.current?.engaged)
      const visible = wanted && !far && currentSpeed <= MAX_DOT_SPEED && dots.size > 0
      points.show = visible
      if (!visible) { hoverLabel.show = false; return }
      const time = currentAnimationTimestamp()
      const step = stepFor(currentSpeed)
      const span = (window: PositionWindow | null) => window ? window.step * (window.ecef.length - 1) : 0
      const covers = (window: PositionWindow | null) => window && time >= window.start && time <= window.start + span(window)
      if (!covers(current) && covers(next)) { current = next; next = null }
      if (!covers(current) || (current && current.step !== step * 1000)) {
        // Time jumped (scrubbing, a new speed) or the window ran out: fetch around now and keep the old dots until it lands.
        if (loadingNext) { loading?.abort(); loading = null; loadingNext = false }
        next = null
        // On the step grid, so visitors looking at the same minute share one answer from the backend.
        load(Math.floor(time / (step * 1000) - 0.5) * step * 1000, step, false, (window) => { current = window })
      } else if (current && !next && time > current.start + span(current) * 0.6) {
        const end = current.start + span(current)
        load(end, step, true, (window) => { next = window })
      }
      if (!current) return
      const position = (time - current.start) / current.step
      const sample = Math.min(current.ecef.length - 2, Math.max(0, Math.floor(position)))
      const t = Math.min(1, Math.max(0, position - sample))
      const a = current.ecef[sample], b = current.ecef[sample + 1]
      for (const [id, point] of dots) {
        const offset = current.index.get(id)
        if (offset === undefined || id === selected) { point.show = false; continue }
        point.position = interpolate(a, b, offset, t, scratch)
        point.show = true
      }
      const hovered = hoveredId !== null ? dots.get(hoveredId) : undefined
      if (hovered?.show) {
        hoverLabel.position = hovered.position
        hoverLabel.show = true
      } else hoverLabel.show = false
    })

    const pickDot = (screen: Cartesian2) => {
      if (!points.show) return null
      const picked = pickAround(scene, screen, 14) as { primitive?: unknown; id?: unknown } | undefined
      return picked && typeof picked.id === 'number' && dots.get(picked.id) === picked.primitive ? picked.id : null
    }
    pickRef.current = pickDot
    const handler = new ScreenSpaceEventHandler(scene.canvas)
    let lastMove = 0
    let farHovered = false
    handler.setInputAction((event: ScreenSpaceEventHandler.MotionEvent) => {
      const now = performance.now()
      if (now - lastMove < 60) return
      lastMove = now
      // In the L1/L2 and deep-space views the far scenes draw the dots; name the one under the pointer.
      if (state.current.show && (farTargetRef.current || farCameraRef.current?.engaged)) {
        const picked = pickAround(scene, event.endPosition, 14) as { id?: { lagrangeId?: number; deepId?: number } } | undefined
        const lagrangeId = picked?.id?.lagrangeId ?? null
        const deepId = picked?.id?.deepId ?? null
        lagrangeSceneRef.current?.hover(lagrangeId)
        deepSceneRef.current?.hover(deepId)
        farHovered = lagrangeId !== null || deepId !== null
        scene.canvas.style.cursor = farHovered ? 'pointer' : ''
        return
      }
      if (farHovered) {
        farHovered = false
        lagrangeSceneRef.current?.hover(null)
        deepSceneRef.current?.hover(null)
        scene.canvas.style.cursor = ''
      }
      const id = pickDot(event.endPosition)
      if (id === hoveredId) return
      hoveredId = id
      hoverLabel.text = id !== null ? state.current.names.get(id) ?? `NORAD ${id}` : ''
      scene.canvas.style.cursor = id !== null ? 'pointer' : ''
    }, ScreenSpaceEventType.MOUSE_MOVE)

    return () => {
      pickRef.current = () => null
      update()
      loading?.abort()
      handler.destroy()
      if (!viewer.isDestroyed()) {
        scene.canvas.style.cursor = ''
        scene.primitives.remove(points)
        scene.primitives.remove(labels)
      }
    }
  }, [dataSource, serverEpoch, globeAttempt, currentAnimationTimestamp, viewerRef, farCameraRef, farTargetRef, lagrangeSceneRef, deepSceneRef])

  // Nudge a render when the filter or toggle changes so a paused globe redraws.
  useEffect(() => { viewerRef.current?.scene.requestRender() }, [idsKey, show, selectedId, viewerRef])

  /** The catalogue dot under a screen point (with a little slack for fingers), or null. */
  return { pick: (screen: Cartesian2) => pickRef.current(screen) }
}
