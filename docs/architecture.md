# Architecture

The frontend owns presentation, camera controls and user interaction. It calls the FastAPI backend over REST. The backend retrieves a configured CelesTrak TLE group, caches it in memory for one hour, propagates selected objects with SGP4 and uses Astropy to convert TEME positions to ITRS/ECEF coordinates. The API returns coordinates in kilometres; Cesium consumes ECEF coordinates in metres.

Docker Compose runs the API on port 8000 and the production-built frontend behind Nginx on port 5173. Nginx forwards `/api/` requests to the backend service. Ground stations are stored in a small SQLite database on a mounted data volume. TLE catalogue data remains an hourly in-memory cache; persistent TLE history can be added later.

## Data flow

```text
CelesTrak TLE -> FastAPI cache -> SGP4 (TEME) -> Astropy (ITRS/ECEF)
                                                    -> REST JSON -> CesiumJS
```

## Initial API contract

Positions include geodetic latitude/longitude/altitude, speed, Earth-fixed Cartesian coordinates, a slightly raised surface projection for the ground track, TLE epoch and TLE age. Orbital inclination, period, apogee and perigee are derived from TLE mean motion and eccentricity. Orbit samples use the same position schema, so both paths can be rendered without another coordinate conversion in the browser.
