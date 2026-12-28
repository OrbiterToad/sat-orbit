# Architecture

The frontend owns presentation, camera controls and user interaction. It calls the FastAPI backend over REST. The backend retrieves configured CelesTrak TLE groups, caches each group’s membership on the mounted data volume and merges them by NORAD ID, propagates selected objects with SGP4 and uses Astropy to convert TEME positions to ITRS/ECEF coordinates. The frontend can select automatic, sample-only or CelesTrak-only orbital data. Provider requests use a two-hour refresh interval, request spacing and an error retry cooldown by default. ESA DISCOSweb enrichment is fetched server-side using `DISCOWEB_ESA_API_KEY` and cached on the mounted data volume for 24 hours. NASA Image and Video Library photos and GIBS browse imagery are fetched only after user request. Five real LEO spacecraft identities with fixed SatNOGS sample TLEs are included for UI exploration when live catalogue data is unavailable. The API returns coordinates in kilometres; Cesium consumes ECEF coordinates in metres. The globe uses CARTO Positron by default and Dark Matter when the dark basemap setting is enabled. Without a CARTO key, the globe uses bundled Natural Earth imagery with lower brightness in dark mode and an optional Esri World Boundaries and Places overlay for country labels.

Docker Compose runs the API on port 8000 and the production-built frontend behind Nginx on port 5173. Nginx forwards `/api/` requests to the backend service. Ground stations and the latest TLE catalogue cache are stored on the mounted data volume. Historical TLE archives can be added later.

## First load

`index.html` paints a small loading screen and pings `/api/health` before the Cesium bundle (about 6 MB) finishes downloading; Cesium loads with `defer`, so it no longer blocks the first paint. The app reuses that ping and keeps checking until the API answers. While it waits, failed requests read as still loading, and a card over the globe shows the server, catalogue, position and orbit steps with a **Try again** action. When the server answers after a failure, the catalogue, position, orbit and metadata requests run again. The last selected satellite's name, orbit period and class are kept in local storage, so a returning visitor sees the name at once and the orbit request starts alongside the first position request.

## Guide pages

The app is empty until its scripts run, and most AI assistants never run them. `guidePlugin.ts` therefore writes plain HTML pages (`/about/`, `/moon-landings/` and others) and `sitemap.xml` at build time, from `src/guide/pages.ts` and the lists the app itself uses. The same plugin adds a `<noscript>` summary to `index.html`. There is no `robots.txt`: crawlers only read it at the root of `orbitertoad.github.io`, outside this repository, and without one everything may be crawled.

## Data flow

```text
CelesTrak TLE -> FastAPI cache -> SGP4 (TEME) -> Astropy (ITRS/ECEF)
                                                    -> REST JSON -> CesiumJS
```

### Sun–Earth L1/L2 spacecraft

```text
Horizons object list (MB) -> discovery job -> lagrange_registry.json (L1 / L2 / earth-moon / deep-space / no-current-data)
Horizons vectors (geocentric ICRF, 1 h, ±60 days) + Sun vector -> rotating frame (x: Sun→Earth, z: orbit normal)
                                                              -> REST JSON -> rotating→Earth-fixed in the browser -> CesiumJS
JPL periodic orbit catalog -> one period integrated (DOP853) -> simulated halo, same rotating frame
ESA DISCOSweb (by COSPAR ID) -> spacecraft metadata
```

The spacecraft list is discovered, not hardcoded. `python -m app.services.lagrange_discovery` lists every negative-ID Horizons spacecraft, asks Horizons for its state now (one request at a time), and classifies it by its distance from the SEMB-L1/L2 points and from Earth. The `lagrange-registry.yml` workflow (Mondays and Thursdays) publishes the registry to the `orbital-data` branch; the backend reads `LAGRANGE_REGISTRY_URL` when set. It runs discovery itself, in the background, only without that URL (registry missing or older than a week), or as a last resort when the published registry is three weeks old. `LAGRANGE_EXCLUDE_IDS` hides junk entries.

Trajectories are interpolated from Horizons, not propagated by sat-orbit: the three-body model omits the Moon, Earth's eccentric orbit and solar pressure, and drifts within days near L1/L2. Horizons responses, the periodic orbit catalog and DISCOSweb lookups are cached on the data volume; the stale copy is served when a source is unreachable. Windows that run past a spacecraft's ephemeris coverage are clamped to it.

In the browser, all L1/L2 geometry is built once in rotating-frame metres. Every frame, Cesium's own Sun model (the same one that lights the globe) and its ICRF→Earth-fixed rotation give one matrix that orients the whole set. Selecting a spacecraft flies the camera out with a logarithmic zoom and keeps it attached to the rotating frame; selecting an Earth satellite flies back and returns to the Earth-fixed controls. Earth-only layers (orbit, ground track, observer marker) are hidden while the camera is out there. Only the selected spacecraft is drawn in the L1/L2 and Sun-centred views, so they stay uncluttered; Earth satellites, L1/L2 and deep-space spacecraft share one catalogue list with an optional Region filter.

### Precomputed trajectories

Horizons answers one query at a time in 1–3 seconds, so that workflow also runs `python -m app.services.precompute_trajectories`. It fetches every L1/L2 spacecraft (hourly, about −100 to +130 days), every deep-space spacecraft and planet (daily, about ±500 days), the Sun, L1, L2 and the full planet orbits, and publishes them as `far_trajectories.json` on the `orbital-data` branch. The backend downloads that file from `FAR_TRAJECTORIES_URL` (and keeps a copy in its data directory) and slices requested windows from it before calling Horizons; only times outside the precomputed window, and planet-centred orbit states, go to Horizons live. The detail panels reuse the window the map already loaded, so opening a spacecraft costs no extra Horizons query. Once the file is three days old the backend looks for a newer one every hour, and at four and a half days it starts the workflow itself, if it has a GitHub token that is allowed to.

### Deep-space spacecraft

The same weekly discovery also classifies spacecraft beyond the Earth–Moon system: inside a planet's sphere of influence they become `planet-orbiter:<planet>`, otherwise `deep-space`. Trajectories, planet positions and full planet orbits come from Horizons in heliocentric ecliptic J2000 coordinates and are cached on the data volume (24 hours for spacecraft, 30 days for planets).

The browser keeps all deep-space geometry in heliocentric metres and places it with one model matrix per frame: ecliptic → ICRF (obliquity) → Earth-fixed (Cesium's ICRF→fixed rotation), translated so Earth's interpolated position lands on the globe. Cesium renders relative to the eye in model space, so Voyager 1's marker at about 2.6 × 10¹³ m stays steady; the camera far plane is raised to 5 × 10¹⁴ m. Selecting a deep-space spacecraft or a preset attaches the camera to this Sun-centred inertial frame. Zooming beyond about 3 million km with nothing far selected switches to the same frame (and back below 2 million km), and planet orbits fade in with distance from Earth: inner planets from about 0.05 AU, outer planets from about 0.5 AU.

## Initial API contract

Positions include geodetic latitude/longitude/altitude, speed, Earth-fixed Cartesian coordinates, a slightly raised surface projection for the ground track, TLE epoch and TLE age. Orbital inclination, period, apogee and perigee are derived from TLE mean motion and eccentricity. Orbit samples use the same position schema, so both paths can be rendered without another coordinate conversion in the browser.

Orbit calculations run one at a time in a worker thread (`backend/app/services/compute.py`), so the server keeps answering while it calculates on Render's small free instance. Answers that are the same for every visitor (catalogue, catalogue positions, planets, Lagrange points) are kept as ready JSON for one to ten minutes.
