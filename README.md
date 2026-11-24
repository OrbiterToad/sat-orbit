# sat-orbit

Web-based satellite tracking and orbital visualisation. The application predicts satellite positions from published Two-Line Element (TLE) sets; it does not receive live GPS telemetry from satellites.

## Current scope

Version 0.1 tracks the International Space Station (NORAD 25544). FastAPI fetches its latest TLE from CelesTrak, propagates it with SGP4 and transforms TEME coordinates to Earth-fixed coordinates with Astropy. The React and CesiumJS frontend displays the ISS, predicted orbit and ground track on a 3D globe. Inclination, period, apogee and perigee are derived from the current TLE.

## Run with Docker

```sh
docker compose up --build
```

Open [http://localhost:5173](http://localhost:5173). The API is available at [http://localhost:8000/docs](http://localhost:8000/docs); health check: `/api/health`.

The frontend container proxies `/api` to the backend. CelesTrak must be reachable from the backend for the first position request. Override `CELESTRAK_URL` in the environment to use another compatible source. Copy `.env.example` to `.env` as a starting point.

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
| GET | `/api/satellites` | ISS summary and TLE age |
| GET | `/api/satellites/25544` | ISS metadata and latest TLE |
| GET | `/api/satellites/25544/position?at=<ISO-8601>` | Position, ground projection and TLE-derived orbital parameters |
| GET | `/api/satellites/25544/orbit?minutes=100&step_seconds=60` | Predicted trajectory samples |

Distances use kilometres, velocity uses kilometres per second, and timestamps are UTC. Satellite positions are predictions whose accuracy depends on TLE age and quality. Orbit samples include both spacecraft coordinates and projected surface coordinates for drawing the ground track.

## Repository layout

```text
backend/   FastAPI API, CelesTrak retrieval, SGP4 and coordinate conversion
frontend/  React, TypeScript, Vite and CesiumJS dashboard
docs/      Architecture and orbital mechanics notes
```
