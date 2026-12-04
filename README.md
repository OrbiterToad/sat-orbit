# sat-orbit

Web-based satellite tracking and orbital visualisation. The application predicts satellite positions from published Two-Line Element (TLE) sets; it does not receive live GPS telemetry from satellites.

## Current scope

The catalogue combines CelesTrak’s Visual, GPS Operational and Active Geosynchronous groups with Molniya spacecraft from GEO Protected Zone Plus. Five LEO spacecraft with fixed SatNOGS sample TLEs are available when live data is unavailable. FastAPI propagates selected TLEs with SGP4 and transforms TEME coordinates to Earth-fixed coordinates with Astropy. The React and CesiumJS frontend displays selected satellites, their predicted orbits and optional ground tracks. Map settings include a removable country-label overlay over the dark no-label CARTO basemap. The timeline supports pausing, playback speeds, stepping and scrubbing across a one-hour window.

## Run with Docker

```sh
docker compose up --build
```

Open [http://localhost:5173](http://localhost:5173). The API is available at [http://localhost:8000/docs](http://localhost:8000/docs); health check: `/api/health`.

The frontend container proxies `/api` to the backend. CelesTrak is refreshed no more than once every two hours by default. The catalogue cache is stored on the mounted `./data` volume and reused after a container restart. `TLE_ERROR_COOLDOWN_SECONDS` limits retries after provider errors, while `TLE_MIN_REQUEST_INTERVAL_SECONDS` spaces upstream requests. The orbital data selector switches between automatic fallback, sample TLEs and CelesTrak-only data. ESA DISCOSweb metadata is cached on the backend for one day and its API key stays server-side. NASA spacecraft photos from the Image and Video Library and Earth-observation previews from GIBS are fetched only after the user clicks Load Images; unsupported sources show an empty state. Copy `.env.example` to `.env` to change these settings. Set `DISCOWEB_ESA_API_KEY` in `.env` to enable object metadata; it is passed only to the backend. NASA's Image and Video Library and GIBS browsing endpoints are public and do not require the NASA API key.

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

Vite proxies `/api` to `localhost:8000`. To use another API URL, set `VITE_API_BASE_URL` when building the frontend.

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
| GET | `/api/groundstations` | Saved observer locations |
| POST | `/api/groundstations` | Save an observer location |
| DELETE | `/api/groundstations/{station_id}` | Delete a saved observer location |
| GET | `/api/satellites/{norad_id}/passes?groundstation_id=1&hours=24` | Upcoming visibility windows for a saved station |

Distances use kilometres, velocity uses kilometres per second, and timestamps are UTC. Satellite positions are predictions whose accuracy depends on TLE age and quality. Orbit samples include both spacecraft coordinates and projected surface coordinates for drawing the ground track. Ground stations are stored in SQLite under `./data` in Docker, so they survive a container restart. Pass predictions use a configurable minimum elevation angle and sample the requested period at one-minute intervals by default.

## Repository layout

```text
backend/   FastAPI API, CelesTrak retrieval, SGP4 and coordinate conversion
frontend/  React, TypeScript, Vite and CesiumJS dashboard
docs/      Architecture and orbital mechanics notes
           API reference and roadmap checklist
```
