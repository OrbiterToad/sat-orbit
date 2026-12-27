import { BoundingSphere, Matrix4, PolylineCollection, SceneMode, type Polyline } from 'cesium'

// What Cesium keeps to itself. Checked before use, so if a later version changes it, the lines are drawn Cesium's way.
type CollectionInternals = { update(frameState?: { mode: SceneMode }): void; _mode?: SceneMode; _modelMatrix?: Matrix4 }
type LineInternals = { _modelMatrix?: Matrix4; _boundingVolume?: BoundingSphere; _boundingVolumeWC?: BoundingSphere }

const cesiumUpdate = (PolylineCollection.prototype as unknown as CollectionInternals).update

/**
 * Lines whose `modelMatrix` changes every frame, as everything in the far views does while Earth turns.
 *
 * Cesium rebuilds and re-uploads every point of a PolylineCollection when its matrix changes. Only the flat maps need
 * that: in 3D the points stay as they are and the graphics card applies the matrix. So in 3D this takes over the new
 * matrix by itself, moves the bounding spheres Cesium uses to skip what is out of view, and leaves the points alone.
 */
export class MovingLines extends PolylineCollection {
  update(frameState?: { mode: SceneMode }) {
    const own = this as unknown as CollectionInternals
    if (this.show && frameState?.mode === SceneMode.SCENE3D && own._mode === SceneMode.SCENE3D && own._modelMatrix) this.takeMatrix(own._modelMatrix)
    cesiumUpdate.call(own, frameState)
  }

  private takeMatrix(drawnWith: Matrix4) {
    const lines: Required<LineInternals>[] = []
    for (let index = 0; index < this.length; index++) {
      const line = this.get(index) as Polyline & LineInternals
      if (!line._modelMatrix || !line._boundingVolume || !line._boundingVolumeWC) return
      lines.push(line as Required<LineInternals>)
    }
    Matrix4.clone(this.modelMatrix, drawnWith)
    for (const line of lines) {
      Matrix4.clone(this.modelMatrix, line._modelMatrix)
      BoundingSphere.transform(line._boundingVolume, this.modelMatrix, line._boundingVolumeWC)
    }
  }
}
