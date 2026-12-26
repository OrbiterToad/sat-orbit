import type { OrbitTag } from './satelliteSearch'
import type { ImageResult } from './SatelliteImage'

export const API = import.meta.env.VITE_API_BASE_URL || '/api'

export type Position = { satellite_id: number; name: string; category: string; timestamp: string; latitude: number; longitude: number; altitude_km: number; velocity_km_s: number; ecef_km: number[]; ground_ecef_km: number[]; tle_epoch: string; tle_age_hours: number; tle_stale: boolean; is_demo?: boolean; orbit_tags?: OrbitTag[]; orbital_parameters: { inclination_deg: number; eccentricity?: number; orbital_period_minutes: number; apogee_altitude_km: number; perigee_altitude_km: number; nodal_precession_deg_per_day?: number; ltan_hours?: number | null }; source: string }
export type CatalogueFreshness = {
  status: 'sample' | 'sample_fallback' | 'snapshot' | 'cached' | 'mixed' | 'synced'
  last_synced_at: string | null
  partial: boolean
}
export type SatelliteImages = {
  spacecraft_photos: { available: boolean; results: ImageResult[]; message: string | null; sources: string[] }
  /** Pictures of the same model, platform, rocket or station, for craft that were never photographed themselves. */
  model_photos?: { label: string; kind: 'model' | 'platform' | 'rocket' | 'station'; note: string; results: ImageResult[] } | null
  satellite_imagery: { direct_products: ImageResult[]; mission_fallback: ImageResult[]; message: string | null; fallback_message: string | null }
}
export type GroundStation = { id: number; name: string; latitude: number; longitude: number; altitude_m: number; min_elevation_deg: number }
