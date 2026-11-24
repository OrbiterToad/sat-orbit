# sat-orbit roadmap

Updated: 2026-11-24

## Completed foundation

- [x] **1. Project foundation (0.1)** — React/TypeScript/Vite, FastAPI, Docker Compose, API contract and project documentation.
- [x] **2. 3D Earth (0.2)** — Cesium globe, camera controls and tracking dashboard.
- [x] **3. First satellite (0.3)** — CelesTrak TLE retrieval, SGP4 propagation, TEME-to-ITRS conversion, position API and ISS rendering.
- [x] **4. Orbit visualisation (0.4)** — Predicted orbit, surface ground track, altitude, speed and TLE-derived orbital elements.
- [x] **5. Satellite catalogue and search (0.5)** — CelesTrak catalogue, cached data, name/NORAD search, orbit category filters and details.
- [x] **6. Time simulation (0.6)** — Playback, speed controls, time stepping and a UTC time scrubber.
- [x] **7. Ground stations and passes (0.7)** — Persistent observer locations, elevation masks and pass windows with peak elevation and azimuth.
- [x] **8. Runtime hardening** — Health checks, failure handling, performance work and deployment guidance.

## Current implementation step

- [x] Default ground track to off.
- [x] Keep catalogue ordering stable when selecting a satellite.
- [x] Remove the unused “OT” profile badge.
- [x] Make the settings button open a modal with Cesium display controls.
- [x] Add icon-only right-panel tabs for selected object, observation point and about.
- [x] Move station selection and next-pass details into the observation-point tab.
- [x] Add initial calculation, data-source and PySatTracker information to the about tab.
- [x] Allow choosing observer latitude and longitude by clicking the globe, then saving it as a ground station.
- [x] Support selecting multiple catalogue satellites and show each selected satellite with its orbit on the globe.
- [x] Add Cesium controls for satellite imagery, 2D/3D view, star background, Sun and Moon visibility.
- [x] Add five recognizable LEO spacecraft (ISS, NOAA 19, Landsat 9, Terra and Cartosat 2A) using fixed SatNOGS sample TLEs when live data is unavailable.
- [x] Reduce upstream traffic with a persistent disk cache, two-hour default refresh, request spacing and a retry cooldown.
- [x] Use the Lucide satellite icon for catalogue and selected-object markers.

## Requested roadmap

### Data and satellite details

- [ ] Add ESA DISCOSweb metadata using the API key from `.env`; keep credentials server-side and show source/refresh information.
- [ ] Expand object details with mission/purpose, dimensions and other available metadata; clearly distinguish unavailable facts.
- [ ] Explore NASA imagery for selected objects using the GIBS token. First identify imagery layers that are actually relevant to each satellite; show source/date and an empty state when none applies.
- [ ] Show TLE epoch and age, flag stale orbital data, and label positions as predictions.

### Orbit coverage and visualisation

- [ ] Add representative MEO navigation satellites, GEO satellites and HEO/Molniya satellites to the live catalogue experience.
- [x] Adapt visible trajectory duration to each satellite’s orbital period, capped at 24 hours by the orbit API.
- [x] Adapt trajectory sampling to orbital duration, targeting roughly 360 samples while retaining finer steps for fast LEO motion.
- [ ] Preserve search, category filters and multi-selection across all orbit classes.
- [ ] Smooth orbit paths and ground tracks; fade their ends and add a subtle direction arrow.
- [x] Add a country-name label overlay toggle using an ArcGIS country/place reference layer over a no-label dark basemap.

### Selection, dashboard and settings

- [x] Support selecting multiple satellites at once and make each selected item visibly green without changing its catalogue position.
- [ ] Selected-object tab: position, orbital parameters, mission/details, imagery when available and useful metadata.
- [ ] Increase small text where needed while preserving a readable dashboard layout.
- [ ] Add keyboard access for controls and tabs, and respect reduced-motion preferences.
- [ ] Persist selected objects, observer locations, map settings and simulation speed between visits.

### Observation and passes

- [x] Allow choosing an observation location directly on the map.
- [ ] Make upcoming passes easier to use with countdown, rise/set times, peak elevation and azimuth, plus sorting/filtering.

### About and product clarity

- [x] Add an about tab explaining the SGP4 prediction/calculation flow, data sources and coordinate conversion.
- [x] Credit PySatTracker as inspiration: https://github.com/EnguerranVidal/PySatTracker.
- [ ] Explain satellite marker/model scale and clarify the prediction limits of TLE-based positions.

## Deferred

- [ ] Automated test coverage — deferred at the user’s request; do not add or run tests until requested.

## Suggested implementation order

1. Improve observation-point selection from the map and pass information.
2. Adapt orbit path length and sampling across LEO, MEO, GEO and HEO.
3. Add visual polish (smooth/fading paths, direction arrows, text sizing, keyboard/motion support).
4. Persist selected objects, observation locations, map settings and simulation speed.
5. Integrate DISCOSweb metadata and investigate which GIBS imagery can honestly be associated with selected objects.
6. Finish release documentation/deployment work.

## Notes

Satellite positions are propagated predictions from TLE data, not live GPS telemetry. The five offline sample entries use real spacecraft identities but fixed SatNOGS TLE snapshots, clearly labeled with their age; they are not refreshed unless live CelesTrak records are available. ESA DISCOSweb is planned for satellite metadata; CelesTrak remains the current orbital-element source. NASA GIBS supplies geospatial imagery layers, so satellite-specific captured imagery must be verified before presenting it as such. The country-label toggle overlays Esri's World Boundaries and Places reference map on a CARTO dark no-label basemap, making the labels removable. During the latest browser check CelesTrak returned HTTP 403; the demo catalogue keeps the interface usable while live data is unavailable.
