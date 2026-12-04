# Architecture

The frontend owns presentation, camera controls and user interaction. It calls the FastAPI backend over REST. The backend retrieves configured CelesTrak TLE groups, caches each group’s membership on the mounted data volume and merges them by NORAD ID, propagates selected objects with SGP4 and uses Astropy to convert TEME positions to ITRS/ECEF coordinates. The frontend can select automatic, sample-only or CelesTrak-only orbital data. Provider requests use a two-hour refresh interval, request spacing and an error retry cooldown by default. ESA DISCOSweb enrichment is fetched server-side using `DISCOWEB_ESA_API_KEY` and cached on the mounted data volume for 24 hours. NASA Image and Video Library photos and GIBS browse imagery are fetched only after user request. Five real LEO spacecraft identities with fixed SatNOGS sample TLEs are included for UI exploration when live catalogue data is unavailable. The API returns coordinates in kilometres; Cesium consumes ECEF coordinates in metres. The globe uses CARTO Positron by default and Dark Matter when the dark basemap setting is enabled. Without a CARTO key, the globe uses bundled Natural Earth imagery with lower brightness in dark mode and an optional Esri World Boundaries and Places overlay for country labels.

Docker Compose runs the API on port 8000 and the production-built frontend behind Nginx on port 5173. Nginx forwards `/api/` requests to the backend service. Ground stations and the latest TLE catalogue cache are stored on the mounted data volume. Historical TLE archives can be added later.

## Data flow

```text
CelesTrak TLE -> FastAPI cache -> SGP4 (TEME) -> Astropy (ITRS/ECEF)
                                                    -> REST JSON -> CesiumJS
```

## Initial API contract

Positions include geodetic latitude/longitude/altitude, speed, Earth-fixed Cartesian coordinates, a slightly raised surface projection for the ground track, TLE epoch and TLE age. Orbital inclination, period, apogee and perigee are derived from TLE mean motion and eccentricity. Orbit samples use the same position schema, so both paths can be rendered without another coordinate conversion in the browser.
