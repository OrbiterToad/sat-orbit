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
- [x] Keep catalogue selection stable in place and highlight the single selected satellite.
- [x] Add Cesium controls for satellite imagery, 2D/3D view, star background, Sun and Moon visibility.
- [x] Add five recognizable LEO spacecraft (ISS, NOAA 19, Landsat 9, Terra and Cartosat 2A) using fixed SatNOGS sample TLEs when live data is unavailable.
- [x] Reduce upstream traffic with a persistent disk cache, two-hour default refresh, request spacing and a retry cooldown.
- [x] Use the Lucide satellite icon for catalogue and selected-object markers.
- [x] Enable satellite following by default.
- [x] Add an orbital-data selector for Auto, Sample and CelesTrak-only sources.
- [x] Remove the Earth/view label from the globe overlay.

## Requested roadmap

### Data and satellite details

- [x] Add ESA DISCOSweb object metadata using the `.env` key on the backend, with a persistent 24-hour cache and source/refresh attribution.
- [x] Add ESA mission, object class, mass, shape, dimensions, launch epoch and operator details when available; explicitly mark unavailable facts.
- [x] Add NASA GIBS Earth-observation previews for supported platforms (Terra and Landsat 9), including source/date and a clear empty state for unsupported satellites; clarify that previews are not spacecraft photos.
- [x] Show the TLE epoch and age, mark elements stale after 72 hours, and label calculated positions as SGP4 predictions.
- [x] Load NASA Image Library spacecraft photos and NASA GIBS imagery only when the user requests images; show source/date and clear empty states.
- [x] Prefer photos that clearly show the selected satellite. Skip images that only show its launch vehicle, and show an unavailable state when no suitable spacecraft photo is found.

### Orbit coverage and visualisation

- [x] Add representative MEO navigation satellites, GEO satellites and HEO/Molniya satellites to the live catalogue experience.
- [x] Show about two future orbits for MEO, GEO and HEO, with a 72-hour API cap and a map control to fit the visible path.
- [x] Adapt trajectory sampling to orbital duration, targeting roughly 360 samples while retaining finer steps for fast LEO motion.
- [x] Preserve search, category filters and single-selection across all orbit classes.
- [x] Animate the selected satellite smoothly between predicted positions at every playback speed. Keep the marker aligned with simulation time when pausing, stepping or scrubbing, and keep it still while playback is paused.
- [x] Apply a time-based gradient to the orbit path and ground track. Distinguish past and upcoming segments, fade the ends, and update the transition as simulation time advances.
- [x] Smooth the orbit path and ground track further and add a subtle arrow to show the direction of travel.
- [x] Add a country-name label overlay toggle using an ArcGIS country/place reference layer over a no-label dark basemap.

### Selection, dashboard and settings

- [x] Use single satellite selection to avoid confusing multi-selection behavior.
- [x] Selected-object tab: position, orbital parameters, mission/details, imagery when available and useful metadata.
- [x] Increase small supporting text in the dashboard panels for readability.
- [ ] Add keyboard access for controls and tabs, and respect reduced-motion preferences.
- [x] Save the selected satellite and map settings in browser local storage. Restore them on reload and fall back to an available satellite if the saved one is missing from the catalogue.
- [ ] Remember the active observer location and simulation speed between visits.

### Loading states

- [x] Show “Loading satellites…” during initial catalogue load and when switching orbital data sources. Show the empty-search message after the catalogue has loaded and a search returns zero matches.
- [x] Show “Calculating position…” while waiting for the selected satellite’s predicted location. Keep the last valid position visible during routine refreshes for that satellite.
- [x] Show “Calculating orbital path…” while the orbit and ground-track data are pending. Clear the previous satellite’s path when selection changes.
- [x] Show separate loading states for NASA spacecraft photos and Earth-observation previews, from lookup through image download. Give each image a clear unavailable or retry state.
- [x] Make loading, empty and error states consistent for ESA metadata, observer locations, pass predictions and map imagery. Announce meaningful status changes for screen readers.

### Observation and passes

- [x] Allow choosing an observation location directly on the map.
- [x] Allow deleting saved ground stations.
- [ ] Make upcoming passes easier to use with countdown, rise/set times, peak elevation and azimuth, plus sorting/filtering.

### About and product clarity

- [x] Add an about tab explaining the SGP4 prediction/calculation flow, data sources and coordinate conversion.
- [x] Credit PySatTracker as inspiration: https://github.com/EnguerranVidal/PySatTracker.
- [x] Explain satellite marker/model scale and clarify the prediction limits of TLE-based positions.

## Deferred

- [ ] Automated test coverage — deferred at the user’s request; do not add or run tests until requested.

## Suggested implementation order

1. Improve observation-point selection from the map and pass information.
2. Adapt orbit path length and sampling across LEO, MEO, GEO and HEO.
3. Improve text sizing, keyboard access and reduced-motion support.
4. Remember the active observer location and simulation speed.
5. Continue object metadata and imagery work for new supported platforms; current ESA and NASA integrations are in place.
6. Finish release documentation/deployment work.

## Notes

Satellite positions are propagated predictions from TLE data, not live GPS telemetry. The five offline sample entries use real spacecraft identities but fixed SatNOGS TLE snapshots, clearly labeled with their age; they are not refreshed unless live CelesTrak records are available. ESA DISCOSweb supplies spacecraft metadata; CelesTrak remains the orbital-element source. NASA Image and Video Library photos are screened for spacecraft identity and subject using titles and captions; NASA GIBS supplies Earth-observation visualizations and is not a spacecraft photo archive. Both image searches run on demand. The public NASA image/GIBS services do not require the NASA API key. The country-label toggle overlays Esri's World Boundaries and Places reference map on a CARTO dark no-label basemap, making the labels removable. Satellite selection is single-select; the list remains in catalogue order and highlights the selected row. Auto uses cached live elements and fills in missing sample spacecraft when available. Sample mode uses the fixed LEO elements.
