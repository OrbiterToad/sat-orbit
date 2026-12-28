# sat-orbit

Web-based satellite tracking and orbital visualisation. The application predicts satellite positions from published Two-Line Element (TLE) sets; it does not receive live GPS telemetry from satellites.

## Screenshots

**ISS on the 3D globe.** The dashed line shows the station’s past path, and the solid line shows where it’s headed.

![The International Space Station and its predicted orbit on the 3D globe against a star field](docs/iss-globe.jpg)

**Where to look during a pass.** The sky chart shows where the ISS rises, peaks, and sets as seen from the Royal Observatory in Greenwich, and when it is bright enough to see.

<img src="docs/iss-pass-sky-chart.jpg" width="440" alt="A visible ISS pass with rise, peak, and set times, reminder buttons, and a compass chart showing the path across the sky">

**James Webb at Sun–Earth L2.** The rotating view follows Webb’s path around the L2 point.

![The James Webb Space Telescope and its trajectory around L2 in the Sun–Earth rotating view](docs/webb-l2.jpg)

## Current scope

The catalogue combines CelesTrak’s Visual, GPS Operational and Active Geosynchronous groups with Molniya spacecraft from GEO Protected Zone Plus, plus the Weather, Earth Resources, GNSS, Space Stations and Science groups that back the mission collections. Visitors can browse by mission, filter by altitude class and by sun-synchronous or polar orbit, and hide rocket bodies and debris. Spacecraft at the Sun–Earth L1 and L2 points (Webb, Euclid, SOHO and others) are discovered from JPL Horizons; selecting one flies the camera out about 1.5 million km into a view that turns with the Sun–Earth line, alongside idealized halo orbits from a three-body simulation. Far-away spacecraft such as Voyager 1 and 2, New Horizons and the Mars orbiters appear in the same scene in a Sun-centred view, and planet orbits fade in as you zoom out from Earth. Five LEO spacecraft with fixed SatNOGS sample TLEs are available when live data is unavailable. FastAPI propagates selected TLEs with SGP4 and transforms TEME coordinates to Earth-fixed coordinates with Astropy. The React and CesiumJS frontend displays selected satellites, their predicted orbits and optional ground tracks. Country labels are on by default and can be turned off in Settings. Enable **Dark basemap** in Settings to switch styles. The app remembers this setting in the browser. The timeline supports pausing, playback speeds, stepping and scrubbing across a one-hour window.

The 3D skybox uses six 2048 × 2048 textures reprojected from the 8K celestial map by Ernie Wright at [NASA’s Scientific Visualization Studio](https://science.nasa.gov/svs/deep-star-maps/). On desktop, a sharper set of six 4096 × 4096 faces cut from the 16K map of [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851) (credit: NASA/Goddard Space Flight Center Scientific Visualization Studio) loads in the background once the page is idle; phones and tablets keep the 2048 set.

## Run with Docker

```sh
docker compose up --build
```

Open [http://localhost:5173](http://localhost:5173). The API is available at [http://localhost:8000/docs](http://localhost:8000/docs); health check: `/api/health`.

The frontend container proxies `/api` to the backend. CelesTrak is refreshed no more than once every two hours by default. The catalogue cache is stored on the mounted `./data` volume and reused after a container restart. `TLE_ERROR_COOLDOWN_SECONDS` limits retries after provider errors, while `TLE_MIN_REQUEST_INTERVAL_SECONDS` spaces upstream requests. The orbital data selector switches between automatic fallback, sample TLEs and CelesTrak-only data. ESA DISCOSweb metadata is cached on the backend for one day and its API key stays server-side. NASA spacecraft photos from the Image and Video Library and Earth-observation previews from GIBS are fetched only when the user opens the Images tab; unsupported sources show an empty state. Copy `.env.example` to `.env` to change these settings. Set `DISCOWEB_ESA_API_KEY` in `.env` to enable object metadata; it is passed only to the backend. NASA's Image and Video Library and GIBS browsing endpoints are public and do not require the NASA API key.

The About tab shows privacy-friendly usage counts: the browser reports a feature name from a fixed list at most once per visit (nothing when Do Not Track or Global Privacy Control is on), and the backend keeps only a total per feature per UTC day, with no cookies, IP addresses or identifiers. Totals are saved to `$DATA_DIR/usage_counts.json`. Set `USAGE_GITHUB_TOKEN` on the backend to a fine-grained token with Contents read and write on this repository to also save them to `usage_counts.json` on the `usage-data` branch (created on first save), so they survive redeploys on hosts without a persistent disk.

The Feedback button in the top bar posts a visitor's message as a public issue in this repository, labelled `feedback` plus `bug` or `enhancement`. The backend creates it with `FEEDBACK_GITHUB_TOKEN` (Issues read and write), or `USAGE_GITHUB_TOKEN` when that isn't set, at most 5 a minute and 50 a day across all visitors. Only the message, the current view, the browser and the window size are passed on.

Set `VITE_CARTO_API_KEY` in the root `.env` to enable CARTO Positron and Dark Matter tiles. The app uses bundled Natural Earth imagery when no CARTO key is configured. Use a CARTO Basemaps key intended for browser use, since the browser sends it to CARTO with each tile request.

## Run locally

Backend:

```sh
python -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn app.main:app --app-dir backend --reload
```

Frontend in another terminal:

```sh
cd frontend
npm install
npm run dev
```

For CARTO tiles, export `VITE_CARTO_API_KEY` in the frontend terminal before running Vite. Vite proxies `/api` to `localhost:8000`. To use another API URL, set `VITE_API_BASE_URL` when building the frontend.

## API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Service health |
| GET | `/api/satellites?source=auto` | Satellite catalogue; choose Auto, Sample or CelesTrak |
| GET | `/api/satellites/{norad_id}` | Satellite metadata and latest TLE |
| GET | `/api/satellites/{norad_id}/metadata` | ESA DISCOSweb spacecraft details |
| GET | `/api/satellites/{norad_id}/imagery` | NASA GIBS Earth-observation metadata |
| GET | `/api/satellites/{norad_id}/spacecraft-image` | NASA Image Library photo, when available |
| GET | `/api/satellites/{norad_id}/position?at=<ISO-8601>` | Position, ground projection and TLE-derived orbital parameters |
| GET | `/api/satellites/{norad_id}/orbit?minutes=100&step_seconds=60` | Predicted trajectory samples |
| GET | `/api/satellites/{norad_id}/passes?latitude=47.37&longitude=8.54&hours=24` | Upcoming visibility windows for an observer location |

Distances use kilometres, velocity uses kilometres per second, and timestamps are UTC. Satellite positions are predictions whose accuracy depends on TLE age and quality. Orbit samples include both spacecraft coordinates and projected surface coordinates for drawing the ground track. Saved ground stations stay in the visitor's browser (localStorage), so nobody else can see them and they survive backend redeploys; the backend only receives the coordinates with each pass request. Pass predictions use a configurable minimum elevation angle and sample the requested period at one-minute intervals by default.

## Repository layout

```text
backend/   FastAPI API, CelesTrak retrieval, SGP4 and coordinate conversion
frontend/  React, TypeScript, Vite and CesiumJS dashboard
docs/      Architecture and orbital mechanics notes
           API reference and roadmap checklist
```
