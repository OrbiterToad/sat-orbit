import { phoneQuery } from '../mobile/phoneLayout'
import { useEffect, useState } from 'react'
import { Cartesian2, Cartesian3, PerspectiveFrustum } from 'cesium'
import type { Globe } from './useGlobe'
import { formatNumberUpTo } from '../format'
import './scale-bar.css'

const KM_PER_AU = 149_597_870.7
const KM_PER_LIGHT_SECOND = 299_792.458
const KM_PER_LIGHT_MINUTE = KM_PER_LIGHT_SECOND * 60

/** Longest the bar may grow, in CSS pixels; it shrinks to the nearest round distance below this. */
const MAX_WIDTH = 120
const MAX_WIDTH_PHONE = 96

type Scale = { width: number; km: number; inAu: boolean }

/** The largest 1, 2 or 5 × 10ⁿ that is at most `value`. */
function roundDown(value: number) {
  const power = 10 ** Math.floor(Math.log10(value))
  const step = value / power
  return (step >= 5 ? 5 : step >= 2 ? 2 : 1) * power
}

/** About two significant figures, with comma thousands, e.g. 0.033, 1.5, 830, 12,000. */
function significant(value: number) {
  const digits = Math.max(0, 1 - Math.floor(Math.log10(value)))
  const factor = 10 ** digits
  return formatNumberUpTo(Math.round(value * factor) / factor, digits)
}

function formatKm(km: number) {
  if (km >= 1e9) return `${formatNumberUpTo(km / 1e9, 2)} billion km`
  if (km >= 1e6) return `${formatNumberUpTo(km / 1e6, 2)} million km`
  return `${formatNumberUpTo(km, 0)} km`
}

/** The bar's distance in km, AU and light travel time. AU is left out when it would round to 0.00…; light-seconds stand in under a light-minute. */
export function scaleLabel(km: number) {
  const parts = [formatKm(km)]
  const au = km / KM_PER_AU
  if (au >= 0.001) parts.push(`${significant(au)} AU`)
  const lightMinutes = km / KM_PER_LIGHT_MINUTE
  parts.push(lightMinutes >= 1 ? `${significant(lightMinutes)} light-min` : `${significant(km / KM_PER_LIGHT_SECOND)} light-sec`)
  return parts
}

const scratch = new Cartesian2()

/**
 * A map scale for the far views. Measured at the distance of the object the camera is centred on, since
 * in a 3D view things nearer or farther than that appear larger or smaller.
 */
export function ScaleBar({ globe }: { globe: Globe }) {
  const [scale, setScale] = useState<Scale | null>(null)
  useEffect(() => {
    const viewer = globe.viewerRef.current
    if (!viewer) return
    const { scene, camera } = viewer
    const phone = window.matchMedia(phoneQuery)
    const update = () => {
      const farCamera = globe.farCameraRef.current
      const canvas = scene.canvas
      if (!farCamera?.engaged || !(camera.frustum instanceof PerspectiveFrustum) || !canvas.clientWidth) return setScale(null)
      // While attached to a far frame, the camera's local position is its offset from the focused object.
      const distance = Cartesian3.magnitude(camera.position)
      const metresPerPixel = camera.frustum.getPixelDimensions(canvas.clientWidth, canvas.clientHeight, distance, 1, scratch).x
      if (!Number.isFinite(metresPerPixel) || metresPerPixel <= 0) return setScale(null)
      const maxKm = metresPerPixel * (phone.matches ? MAX_WIDTH_PHONE : MAX_WIDTH) / 1000
      // From half an AU up, round to whole AU so the outer planets read "10 AU" rather than "1 billion km".
      const inAu = maxKm >= KM_PER_AU / 2
      const km = inAu ? roundDown(maxKm / KM_PER_AU) * KM_PER_AU : roundDown(maxKm)
      const width = Math.round(km * 1000 / metresPerPixel)
      setScale((previous) => previous && previous.width === width && previous.km === km ? previous : { width, km, inAu })
    }
    update()
    return scene.postRender.addEventListener(update)
  }, [globe.viewerRef, globe.farCameraRef])

  if (!scale) return null
  const [km, ...rest] = scaleLabel(scale.km)
  // Lead with the unit the bar was rounded in, so the first number is a round one.
  const parts = scale.inAu ? [rest[0], km, ...rest.slice(1)] : [km, ...rest]
  return <div className="scale-bar" role="img" aria-label={`Scale: ${parts.join(', ')}`} title="Measured at the distance of the object in the centre of the view">
    <span className="scale-bar-label">{parts.map((part, index) => <span key={index}>{part}</span>)}</span>
    <i className="scale-bar-line" style={{ width: scale.width }} aria-hidden="true"/>
  </div>
}
