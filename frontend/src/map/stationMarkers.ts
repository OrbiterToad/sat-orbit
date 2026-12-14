import { useEffect } from 'react'
import { Cartesian2, Cartesian3, Color, HorizontalOrigin, LabelStyle, NearFarScalar, VerticalOrigin } from 'cesium'
import type { FarTarget } from '../lagrange'
import type { GroundStation } from '../api'
import type { Globe } from './useGlobe'

/** Observer marker colors, shared with the map legend. */
export const stationColors = { active: '#6fe0d0', saved: '#8aa3a8', fill: '#0d1620', outline: '#071018' }

// Lucide "satellite-dish" (ISC licence), drawn inside a map pin so its tip marks the exact location.
const dishPaths = ['M4 10a7.31 7.31 0 0 0 10 10Z', 'm9 15 3-3', 'M17 13a6 6 0 0 0-6-6', 'M21 13A10 10 0 0 0 11 3']

/** A ground-station pin as an SVG data URL. 34 × 42 px; the tip is at the bottom centre. */
export function stationPinImage(color: string) {
  const dish = dishPaths.map((d) => `<path d="${d}"/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="42" viewBox="0 0 34 42">`
    + `<path d="M17 40.5C17 40.5 3 26.6 3 17a14 14 0 0 1 28 0c0 9.6-14 23.5-14 23.5Z" fill="${stationColors.fill}" stroke="${stationColors.outline}" stroke-width="4" stroke-linejoin="round"/>`
    + `<path d="M17 40.5C17 40.5 3 26.6 3 17a14 14 0 0 1 28 0c0 9.6-14 23.5-14 23.5Z" fill="${stationColors.fill}" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`
    + `<g transform="translate(7.5 7.5) scale(0.8)" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${dish}</g>`
    + `</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * Marks every saved ground station on the globe and 2D map with a ground-station pin. The active observation point
 * is full size, bright and labelled; other saved stations are smaller and muted. Hidden in the far-space views.
 */
export function useStationMarkers(globe: Globe, groundStations: GroundStation[], activeStationId: number | '', farTarget: FarTarget | null) {
  const { viewerRef, globeAttempt } = globe
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || farTarget) return
    const activeImage = stationPinImage(stationColors.active)
    const savedImage = stationPinImage(stationColors.saved)
    // Draw the active station last so it sits on top where pins overlap.
    const ordered = [...groundStations].sort((a, b) => Number(a.id === activeStationId) - Number(b.id === activeStationId))
    const markers = ordered.map((station) => {
      const active = station.id === activeStationId
      return viewer.entities.add({
        name: station.name,
        position: Cartesian3.fromDegrees(station.longitude, station.latitude, station.altitude_m),
        billboard: {
          image: active ? activeImage : savedImage,
          width: active ? 30 : 22, height: active ? 37 : 27,
          verticalOrigin: VerticalOrigin.BOTTOM,
          // Lift the pin towards the camera so the globe surface does not clip its lower half.
          eyeOffset: new Cartesian3(0, 0, -2_000),
          scaleByDistance: new NearFarScalar(1_000_000, 1, 30_000_000, 0.8),
        },
        label: active ? {
          text: station.name, font: '500 14px DM Sans, sans-serif',
          fillColor: Color.fromCssColorString('#b8eee7'), outlineColor: Color.fromCssColorString(stationColors.outline), outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE, horizontalOrigin: HorizontalOrigin.CENTER, verticalOrigin: VerticalOrigin.BOTTOM,
          pixelOffset: new Cartesian2(0, -42), eyeOffset: new Cartesian3(0, 0, -2_000),
        } : undefined,
      })
    })
    return () => { if (!viewer.isDestroyed()) markers.forEach((marker) => viewer.entities.remove(marker)) }
  }, [activeStationId, groundStations, globeAttempt, farTarget, viewerRef])
}
