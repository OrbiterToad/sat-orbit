import { Cartesian3, Matrix4, type Camera } from 'cesium'

/**
 * How far the camera is from what it looks at, to size one zoom step: its height above Earth, or in a far
 * view its distance from the focused object (there the height would be the distance back to Earth).
 */
export const zoomDistance = (camera: Camera) => Matrix4.equals(camera.transform, Matrix4.IDENTITY)
  ? camera.positionCartographic.height : Cartesian3.magnitude(camera.position)
