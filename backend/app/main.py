from datetime import datetime, timezone
from os import getenv
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

from app.api.groundstations import router as groundstations_router
from app.services.groundstation_service import get_groundstation
from app.services.tle_service import get_catalog_with_freshness, get_tle, group_membership
from app.services.orbit_classification import mission_collections
from app.services.orbital_engine import position_at, orbit_at, orbital_parameters
from app.services.orbital_engine import passes_for_station
from app.services.discos_service import get_discos_metadata
from app.services.gibs_service import get_gibs_imagery
from app.services.satellite_images_service import get_satellite_images
from app.services.mission_summary_service import get_mission_summary
from app.services.nasa_image_service import get_spacecraft_image

app = FastAPI(title="sat-orbit API", version="0.1.0", description="Satellite positions predicted from public orbital elements.")
frontend_origins = [
    origin.strip()
    for origin in getenv("FRONTEND_ORIGINS", "").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost", *frontend_origins],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(groundstations_router)

@app.get("/api/health")
def health():
    return {"status": "ok", "service": "sat-orbit-api"}

@app.get("/api/map/config")
def map_config(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"carto_api_key": getenv("VITE_CARTO_API_KEY", "")}


@app.get("/api/satellites")
async def satellites(
    source: Literal["auto", "sample", "celestrak"] = "auto",
    include_freshness: bool = False,
):
    try:
        catalogue = await get_catalog_with_freshness(source)
        groups = group_membership()
        entries = [{"id": tle.norad_id, "name": tle.name.strip(), "norad_id": tle.norad_id, "category": tle.category, "orbit_tags": tle.orbit_tags, "mission_collections": mission_collections(tle.norad_id, groups), "object_kind": tle.object_kind, "tle_epoch": tle.epoch.isoformat(), "tle_age_hours": tle.age_hours, "tle_stale": tle.is_stale, "is_demo": tle.is_demo} for tle in catalogue.entries]
        if not include_freshness:
            return entries
        return {
            "satellites": entries,
            "freshness": {
                "status": catalogue.status,
                "last_synced_at": catalogue.last_synced_at,
                "partial": catalogue.partial,
            },
        }
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(503, "Satellite catalogue is temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}")
async def satellite_detail(satellite_id: int, source: Literal["auto", "sample", "celestrak"] = "auto"):
    try:
        tle = await get_tle(satellite_id, source)
        return {"id": tle.norad_id, "name": tle.name.strip(), "norad_id": tle.norad_id, "category": tle.category, "orbit_tags": tle.orbit_tags, "mission_collections": mission_collections(tle.norad_id, group_membership()), "object_kind": tle.object_kind, "line1": tle.line1, "line2": tle.line2, "tle_epoch": tle.epoch.isoformat(), "tle_age_hours": tle.age_hours, "tle_stale": tle.is_stale, "is_demo": tle.is_demo, "orbital_parameters": orbital_parameters(tle)}
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, RuntimeError) as exc:
        raise HTTPException(503, "Orbital elements are temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/metadata")
async def satellite_metadata(satellite_id: int):
    try:
        return await get_discos_metadata(satellite_id)
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(502, "ESA DISCOSweb metadata is temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/mission-summary")
async def satellite_mission_summary(satellite_id: int, source: Literal["auto", "sample", "celestrak"] = "auto"):
    if not 1 <= satellite_id <= 999_999:
        raise HTTPException(422, "Invalid NORAD catalogue number.")
    try:
        tle = await get_tle(satellite_id, source)
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(503, "Satellite catalogue is temporarily unavailable.") from exc
    try:
        return await get_mission_summary(tle.norad_id, tle.cospar_id)
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
        raise HTTPException(502, "Satellite mission summary is temporarily unavailable.") from exc


@app.get("/api/satellites/{satellite_id}/imagery")
async def satellite_imagery(satellite_id: int, at: datetime | None = None):
    try:
        return await get_gibs_imagery(satellite_id, at)
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(502, "NASA GIBS imagery metadata is temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/images")
async def satellite_images(
    satellite_id: int,
    at: datetime | None = None,
    source: Literal["auto", "sample", "celestrak"] = "auto",
):
    try:
        tle = await get_tle(satellite_id, source)
        return await get_satellite_images(tle.norad_id, tle.name.strip(), source, at)
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(502, "Satellite images are temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/position")
async def satellite_position(satellite_id: int, at: datetime | None = None, source: Literal["auto", "sample", "celestrak"] = "auto"):
    try:
        return position_at(await get_tle(satellite_id, source), at or datetime.now(timezone.utc))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, RuntimeError) as exc:
        raise HTTPException(503, "Orbital elements are temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/orbit")
async def satellite_orbit(satellite_id: int, at: datetime | None = None, minutes: int = 100, step_seconds: int = 60, source: Literal["auto", "sample", "celestrak"] = "auto"):
    if minutes < 1 or minutes > 4320 or step_seconds < 10 or step_seconds > 3600:
        raise HTTPException(422, "minutes must be 1–4320 and step_seconds 10–3600.")
    if minutes * 60 // step_seconds + 1 > 8641:
        raise HTTPException(422, "An orbital path can contain at most 8641 samples. Increase step_seconds.")
    try:
        tle = await get_tle(satellite_id, source)
        positions = await run_in_threadpool(orbit_at, tle, at or datetime.now(timezone.utc), minutes, step_seconds)
        return {"satellite_id": satellite_id, "positions": positions}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, RuntimeError) as exc:
        raise HTTPException(503, "Orbital elements are temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/passes")
async def satellite_passes(satellite_id: int, groundstation_id: int, at: datetime | None = None, hours: int = 24, step_seconds: int = 60, source: Literal["auto", "sample", "celestrak"] = "auto"):
    if hours < 1 or hours > 48 or step_seconds < 10 or step_seconds > 300:
        raise HTTPException(422, "hours must be 1–48 and step_seconds 10–300.")
    station = get_groundstation(groundstation_id)
    if not station:
        raise HTTPException(404, "Ground station not found.")
    start = at or datetime.now(timezone.utc)
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    start = start.astimezone(timezone.utc)
    try:
        passes = passes_for_station(await get_tle(satellite_id, source), station, start, hours, step_seconds)
        return {"satellite_id": satellite_id, "groundstation": station, "start_time": start.isoformat().replace("+00:00", "Z"), "hours": hours, "minimum_elevation_deg": station["min_elevation_deg"], "passes": passes}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, RuntimeError) as exc:
        raise HTTPException(503, "Orbital elements are temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/spacecraft-image")
async def satellite_spacecraft_image(satellite_id: int, source: Literal["auto", "sample", "celestrak"] = "auto"):
    try:
        tle = await get_tle(satellite_id, source)
        return await get_spacecraft_image(satellite_id, tle.name)
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, RuntimeError) as exc:
        raise HTTPException(502, "NASA Image Library is temporarily unavailable.") from exc
