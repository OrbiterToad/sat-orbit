# sat-orbit roadmap

Updated: 2026-11-24

## Milestones

- [x] **1. Project foundation (0.1)** — React/TypeScript/Vite, FastAPI, Docker Compose, API contract and project documentation.
- [x] **2. 3D Earth (0.2)** — Cesium globe, camera controls and tracking dashboard.
- [x] **3. First satellite (0.3)** — CelesTrak TLE retrieval, SGP4 propagation, TEME-to-ITRS conversion, position API and ISS rendering.
- [x] **4. Orbit visualisation (0.4)** — Predicted orbit, surface ground track, altitude, speed and TLE-derived inclination, period, apogee and perigee.
- [x] **5. Satellite catalogue and search (0.5)** — CelesTrak visual group catalogue, one-hour in-memory refresh cache, name/NORAD search, orbit category filters and selectable detail panels.
- [x] **6. Time simulation (0.6)** — Pause/resume, 1×/10×/60×/300× playback speeds, one-minute step controls and a ±30-minute time scrubber. Position and orbit are recalculated for the selected UTC time.
- [ ] **7. Ground stations and passes (0.7)** — Observer locations, visibility windows and pass details.
- [ ] **8. Production release (1.0)** — Automated test coverage, failure handling, performance work, production deployment guidance and user/technical documentation.

## Current state

The app tracks any satellite in the configured CelesTrak group. The default `visual` group currently returns 156 objects. Search, orbital-class filters and selection work against the cached catalogue. The browser shows a 100-minute predicted orbit plus its ground track and recalculates positions as the simulation clock moves.

The catalogue cache is process memory and is lost when the backend restarts. SQLite persistence and TLE history remain follow-up work if durable caching is needed. Ground track altitude is raised slightly above the ellipsoid to keep it visible in Cesium.

## Next implementation

Milestone 7: add observer locations and calculate satellite visibility windows and upcoming passes.
