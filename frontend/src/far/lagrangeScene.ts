import { sceneSelectedColor } from '../theme/theme'
import {
  Cartesian2, Cartesian3, Color, LabelCollection, LabelStyle, Material, Matrix3, Matrix4,
  PointPrimitiveCollection,
  type Label, type PointPrimitive, type Scene,
} from 'cesium'
import { createFarPath, type FarPath } from '../farPath'
import { MovingLines } from './movingLines'
import type { CraftPose } from '../closeup/craftPose'
import {
  interpolateSeries, rotatingToFixed,
  type FarTarget, type HaloOrbit, type LagrangeClass, type LagrangeSpacecraft, type RotatingSeries,
} from '../lagrange'

// The Sun–Earth rotating view's Cesium scene. Loaded on demand (see far/farScenes.ts).

const kmToCartesian = (km: number[], result = new Cartesian3()) => Cartesian3.fromElements(km[0] * 1000, km[1] * 1000, km[2] * 1000, result)

// Cesium compares against point.position before uploading changes. Never mutate it in place.
const scratchMarker = new Cartesian3()

const colors = {
  // Follows the colour theme; read when the markers are built.
  get selected() { return Color.fromCssColorString(sceneSelectedColor()) },
  spacecraft: Color.fromCssColorString('#9fc4e8'),
  point: Color.fromCssColorString('#f2c16b'),
  earth: Color.fromCssColorString('#6fb7ff'),
  halo: Color.fromCssColorString('#b5bfcb'),
  outline: Color.fromCssColorString('#071018'),
}
const HALF_DAY_MS = 43_200_000
const labelFont = '500 13px DM Sans, sans-serif'

type SceneData = {
  list: LagrangeSpacecraft[]
  trajectories: Map<number, RotatingSeries>
  points: Partial<Record<LagrangeClass, RotatingSeries>>
  halos: Partial<Record<LagrangeClass, HaloOrbit>>
  selectedId: number | null
  showHalos: boolean
  /** Trajectories of the catalogue's other L1/L2 spacecraft, drawn as faint dots. */
  others?: Map<number, RotatingSeries>
}

/**
 * Draws Earth, L1, L2, Lagrange spacecraft and simulated halos in the Sun–Earth rotating frame.
 * Geometry is built once in rotating-frame metres; each frame only the collections' model matrix
 * (rotating → Earth-fixed) and the moving markers change.
 */
export class LagrangeScene {
  private readonly lines = new MovingLines()
  private readonly markers = new PointPrimitiveCollection()
  private readonly labels = new LabelCollection()
  private readonly rotation = new Matrix3()
  readonly modelMatrix = new Matrix4()
  private data: SceneData = { list: [], trajectories: new Map(), points: {}, halos: {}, selectedId: null, showHalos: true }
  private moving: { id: number; series: RotatingSeries; point: PointPrimitive; label: Label }[] = []
  private pointMarkers: { name: LagrangeClass; point: PointPrimitive; label: Label }[] = []
  private haloMarkers: { halo: HaloOrbit; point: PointPrimitive }[] = []
  private selectedPath: { path: FarPath; series: RotatingSeries } | null = null
  private dots: { id: number; series: RotatingSeries; point: PointPrimitive; label: Label }[] = []
  private hovered: number | null = null

  constructor(private readonly scene: Scene) {
    for (const collection of [this.lines, this.markers, this.labels]) {
      collection.show = false
      scene.primitives.add(collection)
    }
  }

  set show(value: boolean) {
    this.lines.show = this.markers.show = this.labels.show = value
    if (this.selectedPath) this.selectedPath.path.show = value
  }

  get show() {
    return this.markers.show
  }

  setData(data: SceneData) {
    this.data = data
    this.lines.removeAll()
    this.markers.removeAll()
    this.labels.removeAll()
    this.moving = []
    this.pointMarkers = []
    this.haloMarkers = []
    this.dots = []
    this.selectedPath?.path.destroy()
    this.selectedPath = null
    const label = (text: string, position: Cartesian3, color: Color, id?: unknown) => this.labels.add({
      text, position, id, font: labelFont, fillColor: color, outlineColor: colors.outline, outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, -10), disableDepthTestDistance: Number.POSITIVE_INFINITY,
    })

    this.markers.add({ id: { planet: 'earth' }, position: Cartesian3.ZERO, pixelSize: 9, color: colors.earth, outlineColor: colors.outline, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY })
    label('Earth', Cartesian3.ZERO, colors.earth, { planet: 'earth' })

    for (const name of ['L1', 'L2'] as const) {
      const series = data.points[name]
      const start = series?.positions[0]
      if (!start) continue
      const position = kmToCartesian(start)
      this.pointMarkers.push({
        name,
        point: this.markers.add({ position, pixelSize: 7, color: Color.TRANSPARENT, outlineColor: colors.point, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY }),
        label: label(name, position, colors.point),
      })
    }

    if (data.showHalos) {
      for (const halo of Object.values(data.halos)) {
        if (!halo) continue
        this.lines.add({
          positions: halo.rotating_km.map((km) => kmToCartesian(km)),
          width: 1.5,
          material: Material.fromType('PolylineDash', { color: colors.halo.withAlpha(0.55), dashLength: 18 }),
        })
        this.haloMarkers.push({ halo, point: this.markers.add({ position: kmToCartesian(halo.rotating_km[0]), pixelSize: 6, color: Color.TRANSPARENT, outlineColor: colors.halo, outlineWidth: 1.5, disableDepthTestDistance: Number.POSITIVE_INFINITY }) })
      }
    }

    // Only the selected spacecraft is drawn; the others would clutter the view.
    for (const spacecraft of data.list.filter((item) => item.id === data.selectedId)) {
      const series = data.trajectories.get(spacecraft.id)
      if (!series?.positions.length) continue
      const selected = spacecraft.id === data.selectedId
      if (selected) {
        const path = createFarPath(this.scene, this.lines, series.times, (time) => interpolateSeries(series, time), this.modelMatrix)
        path.show = this.show
        this.selectedPath = { path, series }
      } else {
        this.lines.add({ positions: series.positions.map((km) => kmToCartesian(km)), width: 1, material: Material.fromType('Color', { color: colors.spacecraft.withAlpha(0.28) }) })
      }
      // The selected spacecraft uses the same on-screen satellite icon as Earth satellites (see selectedWorldPosition).
      if (selected) continue
      const id = { lagrangeId: spacecraft.id }
      this.moving.push({
        id: spacecraft.id,
        series,
        point: this.markers.add({
          id, position: kmToCartesian(series.positions[0]), pixelSize: selected ? 11 : 7,
          color: selected ? colors.selected : colors.spacecraft, outlineColor: colors.outline, outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        }),
        label: label(spacecraft.name, kmToCartesian(series.positions[0]), selected ? colors.selected : colors.spacecraft, id),
      })
    }
    // The catalogue's other spacecraft, when "Catalogue as dots" is on: small faint dots, named on hover.
    for (const [craftId, series] of data.others ?? []) {
      if (craftId === data.selectedId || !series.positions.length) continue
      const name = data.list.find((item) => item.id === craftId)?.name
      if (!name) continue
      const id = { lagrangeId: craftId }
      const start = kmToCartesian(series.positions[0])
      this.dots.push({
        id: craftId, series,
        point: this.markers.add({ id, position: start, pixelSize: 4, color: colors.spacecraft.withAlpha(0.5), disableDepthTestDistance: Number.POSITIVE_INFINITY }),
        label: label(name, start, colors.spacecraft.withAlpha(0.9), id),
      })
    }
    this.scene.requestRender()
  }

  /** Names one catalogue dot (the one under the pointer), or none. */
  hover(id: number | null) {
    if (id === this.hovered) return
    this.hovered = id
    this.scene.requestRender()
  }

  /** Move markers to `time` and orient everything for that moment. */
  update(time: number) {
    rotatingToFixed(time, this.rotation)
    Matrix4.fromRotationTranslation(this.rotation, Cartesian3.ZERO, this.modelMatrix)
    this.lines.modelMatrix = this.markers.modelMatrix = this.labels.modelMatrix = this.modelMatrix
    for (const marker of this.moving) {
      const position = interpolateSeries(marker.series, time)
      marker.point.show = marker.label.show = Boolean(position)
      if (!position) continue
      marker.point.position = kmToCartesian(position, scratchMarker)
      marker.label.position = marker.point.position
    }
    for (const dot of this.dots) {
      const position = interpolateSeries(dot.series, time)
      dot.point.show = Boolean(position)
      dot.label.show = Boolean(position) && dot.id === this.hovered
      if (!position) continue
      dot.point.position = kmToCartesian(position, scratchMarker)
      dot.label.position = dot.point.position
    }
    for (const marker of this.pointMarkers) {
      const series = this.data.points[marker.name]
      const position = series && interpolateSeries(series, time)
      if (position) marker.label.position = marker.point.position = kmToCartesian(position)
    }
    for (const { halo, point } of this.haloMarkers) {
      // The simulated halo has no real phase; loop the clock over one period.
      const period = halo.period_seconds * 1000
      const phase = ((time % period) + period) % period / period
      const place = phase * (halo.rotating_km.length - 1)
      const index = Math.min(halo.rotating_km.length - 2, Math.floor(place))
      const next = halo.rotating_km[index + 1]
      point.position = kmToCartesian(halo.rotating_km[index].map((km, axis) => km + (next[axis] - km) * (place - index)), scratchMarker)
    }
    this.selectedPath?.path.update(time)
  }

  /** World (Earth-fixed, m) position of the selected spacecraft at `time`, after `update`. */
  selectedWorldPosition(time: number, result: Cartesian3) {
    const series = this.selectedPath?.series
    const position = series && interpolateSeries(series, time)
    return position ? Matrix4.multiplyByPoint(this.modelMatrix, kmToCartesian(position, result), result) : null
  }

  /** How a spacecraft sits in the world at `time`, for its 3D model. */
  poseOf(target: FarTarget, time: number): CraftPose | null {
    const position = this.positionOf(target, time)
    if (!position) return null
    // Over a day, because the hourly samples are joined by straight lines.
    const before = this.positionOf(target, time - HALF_DAY_MS) ?? position
    const after = this.positionOf(target, time + HALF_DAY_MS) ?? position
    const rotation = rotatingToFixed(time, new Matrix3())
    const world = (value: number[]) => Matrix3.multiplyByVector(rotation, Cartesian3.fromArray(value), new Cartesian3())
    return {
      position: world(position.map((km) => km * 1000)), along: world(after.map((km, axis) => km - before[axis])),
      up: world([0, 0, 1]), sun: world([-1, 0, 0]), clearance: (Math.hypot(...position) - 6378) * 1000,
    }
  }

  /** Local (rotating-frame, km) position of a spacecraft or point at `time`. */
  positionOf(target: FarTarget, time: number): number[] | null {
    if (target.kind === 'spacecraft') {
      const series = this.data.trajectories.get(target.id)
      return series ? interpolateSeries(series, time) : null
    }
    if (target.kind !== 'point') return null
    if (target.point === 'both') return [0, 0, 0]
    const series = this.data.points[target.point]
    return series ? interpolateSeries(series, time) : null
  }

  destroy() {
    this.selectedPath?.path.destroy()
    if (this.scene.isDestroyed()) return
    for (const collection of [this.lines, this.markers, this.labels]) this.scene.primitives.remove(collection)
  }
}
