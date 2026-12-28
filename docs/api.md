# API reference

All routes are under `/api`. The interactive OpenAPI page is available at `/docs`.

## Health

`GET /api/health` returns `{ "status": "ok", "service": "sat-orbit-api" }` when the API process is ready to serve requests.

`GET /api/status/sources` reports the health of each outside data source for the About tab's "Data health" card: CelesTrak, JPL Horizons, ESA DISCOS, NASA's image library, Wikimedia Commons, Wikipedia and the usage-counts save to GitHub. Each entry has `status` (`ok`, `stale`, `failed`, `unknown` or `off`), `last_ok`, `last_failure` and a short `last_error`, plus `data_at` where the data comes from a saved file (the CelesTrak snapshot, the weekly trajectory file, the last usage save). Request results are kept in memory and start empty after a restart; `server_started_at` says when that was. Cached for one minute.

## Satellite catalogue and propagation

`GET /satellites?source=auto|sample|celestrak` returns the configured CelesTrak group and five real LEO identities with fixed SatNOGS sample TLEs by default. `sample` lists only the samples; `celestrak` lists live or cached CelesTrak records and returns 503 if none are available. The selected source is also accepted by detail, position, orbit, pass and spacecraft-image routes. The sample TLE epoch and age remain visible so they are not mistaken for fresh data. Provider errors trigger a `TLE_ERROR_COOLDOWN_SECONDS` retry cooldown, and upstream requests are spaced by `TLE_MIN_REQUEST_INTERVAL_SECONDS`.

Add `include_freshness=true` to return an object with `satellites` and `freshness`. The `freshness` object includes `status`, `last_synced_at`, and `partial`. The timestamp is the latest successful CelesTrak group sync in UTC and is null for `sample` and `sample_fallback`. CelesTrak status is `synced` when all returned groups refreshed for this request, `mixed` when the response also uses cached groups, `cached` when all returned groups came from the cache, or `snapshot` when the server uses a hosted catalogue snapshot. When the snapshot's newest group is more than 4 hours old (`TLE_DIRECT_FALLBACK_AFTER_SECONDS`), the server, at most once every 2 hours (`TLE_DIRECT_FALLBACK_EVERY_SECONDS`), starts the snapshot workflow on GitHub (`TLE_SNAPSHOT_WORKFLOW`, needs a token with Actions write access: `TLE_GITHUB_TOKEN`, else `USAGE_GITHUB_TOKEN`). Without that permission it fetches the CelesTrak groups itself in the background and, with Contents write access, publishes them to the snapshot branch so a restart doesn't fetch again. `partial` is true if the CelesTrak catalogue is missing any configured groups.

Each catalogue entry also includes:

- `orbit_tags`: `SSO` (sun-synchronous) and/or `PO` (polar), possibly empty. These sit alongside `category` and never change it. See [orbital mechanics notes](orbital-mechanics.md) for the rules and their settings.
- `mission_collections`: any of `weather`, `earth-observation`, `navigation`, `stations` and `science`, from membership of the CelesTrak `weather`, `resource`, `gnss`/`gps-ops`, `stations` and `science` groups (`CELESTRAK_MISSION_GROUPS`). The five sample spacecraft carry fixed collections so the filters also work in sample mode.
- `object_kind`: `payload`, `rocket-body` or `debris`, from CelesTrak naming conventions (`R/B`, `DEB` and similar). Rocket bodies whose names lack these markers are listed as payloads.

`GET /satellites/{norad_id}` returns the latest available TLE lines, epoch and age, stale status, the fields above, and derived orbital parameters. `orbital_parameters` includes `raan_deg`, `nodal_precession_deg_per_day` (first-order J2 rate of the orbit plane) and, for sun-synchronous orbits only, `ltan_hours`: the mean local solar time of the ascending node at TLE epoch, in decimal hours. Position and orbit samples include `orbit_tags` and the same orbital parameters.

`GET /satellites/{norad_id}/metadata` returns cached ESA DISCOSweb mission, class, mass, shape, dimensions, launch and operator data where available. Results are cached on disk for 24 hours; the DISCOSweb key is read only by the backend.

`GET /satellites/{norad_id}/mission-summary?source=auto` returns a short English Wikipedia excerpt as `summary` and its article URL as `source_url`. The backend looks up the NORAD catalogue number and international designator through Wikidata, preferring the NORAD match. Both fields are null when no unambiguous article is available, or when its title only redirects to an article about something else. Results are cached on disk for seven days when an article is found and 12 hours when no article is available. Expired results are served if Wikimedia is unavailable.

`GET /satellites/{norad_id}/imagery?at=...` returns a matching NASA GIBS Earth-observation layer and its latest available date for that layer, or an explicit empty state. Current mappings are Terra/MODIS and Landsat 9/HLS L30. Results are cached on disk for six hours per satellite and requested date, including dates with no imagery. Expired results are served if GIBS is unavailable. GIBS previews are processed Earth-observation products, not photos of the spacecraft or images from its current pass.

`GET /satellites/{norad_id}/images` returns `spacecraft_photos`, `model_photos` and `satellite_imagery`. Photos of the craft itself come first from the picture and Wikimedia Commons category that Wikidata links to its NORAD number (`image_links.py`, refreshed weekly on the `orbital-data` branch), then from name searches in NASA's library and Wikimedia Commons. `model_photos` (or `null`) holds hand-picked pictures of the same model, platform, rocket or station, matched by catalogue name or GCAT platform (`image_families.py`); its `kind` says which. `illustration` marks drawings, renderings and scale models.

`GET /satellites/{norad_id}/spacecraft-image?source=auto` searches NASA's Image and Video Library by satellite title and returns a directly matched photo when available, or an explicit empty state. Results are cached on disk for 24 hours per satellite, including no-match results. Expired results are served if NASA is unavailable. NASA image search and GIBS lookup are started by the UI only when the user presses **Load images**; NASA Image Library preview URLs are used for the photo.

`GET /satellites/{norad_id}/position?at=2026-11-24T21:00:00Z` propagates one position. The optional `at` parameter is an ISO-8601 timestamp; naive timestamps are interpreted as UTC. The response includes geodetic coordinates, speed, ECEF and ground-projection positions, TLE epoch and age, a stale flag (72-hour default), and orbital parameters. Positions are SGP4 predictions, not live telemetry.

`GET /satellites/{norad_id}/orbit?at=...&minutes=100&step_seconds=60` returns sampled future positions. The satellite's details (name, TLE epoch and age, orbital parameters, source) come once at the top level; each entry in `positions` has only `timestamp`, `latitude`, `longitude`, `altitude_km`, `velocity_km_s`, `ecef_km` and `ground_ecef_km`. The frontend keeps the compact LEO view and requests about two orbits ahead for MEO, GEO and HEO, with up to a quarter orbit of history. HEO uses finer samples to capture motion around perigee. `minutes` is limited to 1–4320 and `step_seconds` to 10–3600. Each response is limited to 8,641 samples.

`GET /satellites/{norad_id}/passes?latitude=47.37&longitude=8.54&at=...&hours=24&step_seconds=60` predicts visibility windows for an observer. `latitude` (−90 to 90) and `longitude` (−180 to 180) are degrees and required; optional `altitude_m` (default 0) and `min_elevation_deg` (default 10) set the observer height and elevation mask. The response echoes them as `observer`. `hours` is limited to 1–48 and `step_seconds` to 10–300. Rise and set times are interpolated between propagation samples. Peak elevation and azimuth come from the highest sampled point in the window. `already_visible_at_start` flags a pass that began before the window. A null `set_time` means the pass remains visible at the end of the window.

## Sun–Earth L1/L2 spacecraft

`GET /lagrange/spacecraft?class=L1|L2` lists registry entries classified `L1` or `L2` (both by default) with `id` (Horizons ID), `name`, `cospar_id`, `aliases`, `classification`, `reference_distance_km` (distance from the point at discovery) and `distance_from_earth_km`. The response also has `status` (`ready`, `discovering` while the first discovery runs, or `refreshing`), `discovered_at` and discovery `progress`.

`GET /lagrange/spacecraft/{id}?at=...&window_at=...` returns the registry entry plus `metrics` at `at`: rotating-frame position, distance from Earth, L1 and L2, speed relative to Earth (non-rotating) (all null where Horizons has no data for the craft at that time), and `orbit_extent_km` (x/y/z extent of the path around its nearest point over the window). `discos` holds ESA DISCOSweb metadata matched by COSPAR ID, or null with `discos_message` explaining why.

`GET /lagrange/spacecraft/{id}/trajectory?at=...` returns hourly `times`, `rotating_km` and `speed_km_s` over a day-aligned ±60-day window around `at` (`LAGRANGE_WINDOW_DAYS`), with `fetched_at` and `cache_stale`. The 72-hour `/orbit` cap does not apply. Positions are in the Sun–Earth rotating frame: origin at Earth's centre, x from the Sun towards Earth, z along Earth's orbit normal.

`GET /lagrange/points?at=...` returns the SEMB-L1 and SEMB-L2 positions over the same window, in the same frame.

`GET /lagrange/halo?libr=1|2` returns an idealized halo orbit with `simulated: true`: one period of a classical halo from JPL's Three-Body Periodic Orbit Catalog, integrated with DOP853 (rtol 1e-12), plus `period_seconds`, amplitudes and `closure_error_km`. Its phase is arbitrary and it is not any spacecraft's path.

Horizons errors return 503 when nothing is cached; an object without ephemeris for the window returns 404.

## Deep-space spacecraft and planets

All positions here are heliocentric, ecliptic J2000, in km and km/s, from JPL Horizons.

`GET /deep-space/spacecraft` lists registry entries classified `deep-space` or `planet-orbiter:<planet>` (a spacecraft inside that planet's sphere of influence at discovery, landers included), with the same fields and `status` as the L1/L2 list.

`GET /deep-space/spacecraft/{id}?at=...&window_at=...` returns the entry plus `metrics`: distance from the Sun and from Earth (km and AU), one-way `light_time_seconds`, heliocentric speed and speed relative to Earth, all null where Horizons has no data for the craft at that time. For planet orbiters, `planet_orbit` holds the semi-major axis, eccentricity, inclination to the planet's equator and period from a planet-centred Horizons state, and `tags` contains `AO` for an areostationary Mars orbit. `discos` and `discos_message` work as for L1/L2.

Near a planet these numbers come from the planet's own path plus the spacecraft's planet-centred position, because daily samples can't follow an orbit of a few hours. When Horizons has no such position for a planet orbiter, the distances are the planet's and both speeds are null. In the list, a planet orbiter within 200,000 km of its planet gets the planet's distance. For rovers and landers, `surface.altitude_km` is the height above the planet's mean radius, not an elevation.

`GET /deep-space/spacecraft/{id}/trajectory?at=...` returns daily `times`, `positions_km` and `velocities_km_s` over ±1 year around `at` (`DEEP_SPACE_WINDOW_DAYS`).

`GET /deep-space/planets?at=...` returns daily samples for Mercury–Neptune and Pluto (outer planets as system barycentres) and Earth over the same window. `GET /deep-space/planets/orbits` returns one full orbit per planet, about 360 samples each, cached for 30 days. `GET /deep-space/dwarf-planets?at=...` returns the same daily samples plus an `orbits` object for Ceres, Makemake and Eris. `GET /deep-space/moons?at=...` returns planet-centred samples for Phobos and Deimos, the large moons of Jupiter and Saturn, and Charon; add `planet=mars` (or `jupiter`, `saturn`, `pluto`) for one planet's moons.

Both detail routes take an optional `window_at`: the `at` the client used for the trajectory request, so the metrics reuse that already-loaded window instead of querying Horizons again. Trajectory windows inside the published `far_trajectories.json` (`FAR_TRAJECTORIES_URL`) are served from it without calling Horizons.

`GET /far/spacecraft/{id}/mission-summary` and `GET /far/spacecraft/{id}/images` work for any L1/L2 or deep-space registry entry, like their `/satellites/{id}/...` counterparts. The summary is matched on Wikidata by COSPAR ID, or comes from a hand-kept article title where that finds nothing (`FAR_ARTICLES`). Images come from NASA and Wikimedia Commons by name; `direct_products` is always empty because NASA GIBS only holds Earth imagery.

## Ground stations

Saved observer locations are kept only in the visitor's browser (localStorage key `sat-orbit.ground-stations`). The backend stores no locations; the pass endpoint receives the observer's coordinates with each request.

## Feedback

`POST /feedback` with `kind` (`bug`, `feature` or `other`), `message` (3 to 4,000 characters) and optionally `view` (the page's query string) and `screen` (such as `1440x900`) creates a public GitHub issue and returns its `url`. It answers 429 above 5 messages a minute or 50 a day, and 503 when no token is set or GitHub refuses.

## Units and errors

Satellite distance fields use kilometres, speed uses kilometres per second, angular fields use degrees, and response timestamps use UTC. Unknown NORAD IDs return 404, invalid ranges return 422, and unavailable CelesTrak data returns 503.
