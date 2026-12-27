import type { SurfaceSite } from './surfaceSites'

/**
 * Landing facts for the rovers and landers JPL Horizons tracks, by Horizons ID, so they are listed and headed like the
 * fixed sites in surfaceSites.ts. Landing dates are UTC and coordinates are where each touched down (NASA/JPL),
 * planetocentric and east-positive.
 */
export const TRACKED_LANDINGS: Record<number, Pick<SurfaceSite, 'landed' | 'lat' | 'lon' | 'note'>> = {
  [-254]: { landed: '2004-01-04', lat: -14.5684, lon: 175.4726, note: 'Landed in Gusev crater and drove 7.7 km; last heard from in 2010.' },
  [-253]: { landed: '2004-01-25', lat: -1.9462, lon: -5.5266, note: 'Landed in Meridiani Planum and drove 45 km, farther than any other rover; last heard from in 2018.' },
  [-76]: { landed: '2012-08-06', lat: -4.5895, lon: 137.4417, note: 'Landed in Gale crater, where it is climbing Mount Sharp.' },
  [-189]: { landed: '2018-11-26', lat: 4.5024, lon: 135.6234, note: 'Listened for marsquakes in Elysium Planitia until 2022.' },
}
