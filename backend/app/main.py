from datetime import datetime, timedelta, timezone
import time
from os import getenv
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse

from app.services.tle_service import get_catalog_with_freshness, get_tle, group_membership
from app.services.orbit_classification import mission_collections, recently_launched
from app.services.orbital_engine import FIRST_LAUNCH, LATEST_TIME, catalogue_positions, position_at, orbit_at, orbital_parameters, orbit_summary
from app.services.orbital_engine import passes_for_station
from app.services.discos_service import get_discos_metadata
from app.services.gibs_service import get_gibs_imagery
from app.services.satellite_images_service import get_satellite_images, site_aliases
from app.services.mission_summary_service import FAR_ARTICLES, get_mission_summary
from app.services.nasa_image_service import get_spacecraft_image
from app.services import compute, data_sources, deep_space_service, far_distances, horizons_service, lagrange_service, moon_service, spacecraft_build, surface_craft, usage_counts
from app.services import feedback_service
from app.services.cr3bp_service import get_halo
from app.services.discos_service import get_discos_metadata_by_cospar
from app.services.horizons_service import HorizonsUnavailable, NoEphemeris
from app.cache_headers import CacheHeadersMiddleware

app = FastAPI(title="sat-orbit API", version="0.1.0", description="Satellite positions predicted from public orbital elements.")
# How long answers that are the same for every visitor are reused (see compute.py).
LIST_SECONDS = 60
POSITIONS_SECONDS = 300
FAR_SECONDS = 600
frontend_origins = [
    origin.strip()
    for origin in getenv("FRONTEND_ORIGINS", "").split(",")
    if origin.strip()
]
# Added first so CORS wraps it and adds its headers to cached and 304 responses too.
app.add_middleware(CacheHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost", *frontend_origins],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(OverflowError)
async def date_out_of_range(request: Request, exc: OverflowError):
    """Dates at the very edge of the calendar (years 1 and 9999) can't be shifted to UTC or widened into a window."""
    return JSONResponse({"detail": "This date is out of range."}, status_code=422)


@app.on_event("startup")
async def warm_up_far_data():
    # Load the precomputed trajectories and halos in the background so first requests are fast.
    import asyncio
    from app.services import cr3bp_service, horizons_service
    asyncio.create_task(horizons_service.warm_up())
    asyncio.create_task(cr3bp_service.warm_up())
    asyncio.create_task(usage_counts.load())
    asyncio.create_task(usage_counts.run_periodic_saves())


@app.on_event("shutdown")
async def save_usage_counts():
    await usage_counts.shutdown()


@app.post("/api/usage/{event}", status_code=204)
def count_usage(event: str):
    """Add one to today's total for a feature. Nothing about the visitor is stored."""
    if not usage_counts.record(event, time.monotonic()):
        raise HTTPException(404, "Unknown feature.")
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@app.get("/api/usage")
def usage_summary(days: int = Query(30, ge=1, le=365)):
    """How often each feature was used over the last `days` days (UTC), most used first."""
    return usage_counts.counts.summary(days)


@app.post("/api/feedback", status_code=201)
async def send_feedback(feedback: feedback_service.Feedback, request: Request):
    """Post a visitor's bug report, feature request or feedback as a public GitHub issue."""
    try:
        return {"url": await feedback_service.send(feedback, request.headers.get("user-agent", ""))}
    except feedback_service.TooMany as exc:
        raise HTTPException(429, "Too many messages right now.") from exc
    except feedback_service.Unavailable as exc:
        raise HTTPException(503, "Feedback can't be sent right now.") from exc

@app.get("/api/health")
def health():
    return {"status": "ok", "service": "sat-orbit-api"}

@app.get("/api/status/sources")
def data_source_status():
    """When each outside data source last answered and whether its last try failed (About tab)."""
    return data_sources.report()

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

        def listing() -> list[dict]:
            return [{"id": tle.norad_id, "name": tle.name.strip(), "norad_id": tle.norad_id, "category": tle.category, "orbit_tags": tle.orbit_tags, "mission_collections": mission_collections(tle.norad_id, groups), "recently_launched": recently_launched(tle.norad_id, groups), "cospar_id": tle.cospar_id, "object_kind": tle.object_kind, "tle_epoch": tle.epoch.isoformat(), "tle_age_hours": tle.age_hours, "tle_stale": tle.is_stale, "is_demo": tle.is_demo, **orbit_summary(tle)} for tle in catalogue.entries]

        synced = (catalogue.status, catalogue.last_synced_at)
        if not include_freshness:
            return await compute.shared_calculation(("satellites", source, synced), LIST_SECONDS, listing)
        return await compute.shared_calculation(("satellites+freshness", source, synced), LIST_SECONDS, lambda: {
            "satellites": listing(),
            "freshness": {
                "status": catalogue.status,
                "last_synced_at": catalogue.last_synced_at.isoformat() if catalogue.last_synced_at else None,
                "partial": catalogue.partial,
            },
        })
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(503, "Satellite catalogue is temporarily unavailable.") from exc

@app.get("/api/satellites/positions")
async def satellites_positions(
    at: datetime | None = None,
    step_seconds: int = 60,
    samples: int = 2,
    source: Literal["auto", "sample", "celestrak"] = "auto",
):
    """Positions of the whole catalogue at `samples` moments `step_seconds` apart, for the globe's catalogue dots."""
    if not 1 <= samples <= 5 or not 10 <= step_seconds <= 600:
        raise HTTPException(422, "samples must be 1–5 and step_seconds 10–600.")
    start = at or datetime.now(timezone.utc)
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    # SGP4 gets slower the further a time is from the elements, and here it runs for the whole catalogue: the year
    # 9999 would keep the server busy for minutes.
    if not FIRST_LAUNCH <= start < LATEST_TIME:
        raise HTTPException(422, f"Positions are only predicted from {FIRST_LAUNCH.year} to {LATEST_TIME.year}.")
    times = [start + timedelta(seconds=step_seconds * index) for index in range(samples)]
    try:
        catalogue = await get_catalog_with_freshness(source)
        key = ("positions", source, catalogue.last_synced_at, start, step_seconds, samples)
        return await compute.shared_calculation(key, POSITIONS_SECONDS, catalogue_positions, catalogue.entries, times)
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(503, "Satellite positions are temporarily unavailable.") from exc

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
    if not 1 <= satellite_id <= 999_999:
        raise HTTPException(422, "Invalid NORAD catalogue number.")
    build = await spacecraft_build.lookup(satellite_id)
    try:
        return {**await get_discos_metadata(satellite_id), "build": build}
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
    response: Response,
    at: datetime | None = None,
    source: Literal["auto", "sample", "celestrak"] = "auto",
):
    try:
        tle = await get_tle(satellite_id, source)
        return _uncached_if_incomplete(response, await get_satellite_images(tle.norad_id, tle.name.strip(), source, at, cospar_id=tle.cospar_id))
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(502, "Satellite images are temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/position")
async def satellite_position(satellite_id: int, at: datetime | None = None, source: Literal["auto", "sample", "celestrak"] = "auto"):
    try:
        return await compute.run(position_at, await get_tle(satellite_id, source), at or datetime.now(timezone.utc))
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
        # Already plain JSON values: a ready response skips FastAPI's slow walk over every number of a long path.
        return JSONResponse(await compute.run(orbit_at, tle, at or datetime.now(timezone.utc), minutes, step_seconds))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (httpx.HTTPError, RuntimeError) as exc:
        raise HTTPException(503, "Orbital elements are temporarily unavailable.") from exc

@app.get("/api/satellites/{satellite_id}/passes")
async def satellite_passes(satellite_id: int,
                           latitude: float = Query(ge=-90, le=90), longitude: float = Query(ge=-180, le=180),
                           altitude_m: float = Query(0, ge=-500, le=9000), min_elevation_deg: float = Query(10, ge=0, le=90),
                           at: datetime | None = None, hours: int = 24, step_seconds: int = 60, source: Literal["auto", "sample", "celestrak"] = "auto"):
    if hours < 1 or hours > 48 or step_seconds < 10 or step_seconds > 300:
        raise HTTPException(422, "hours must be 1–48 and step_seconds 10–300.")
    # Observer locations live only in the visitor's browser and are sent with each request, never stored.
    station = {"latitude": latitude, "longitude": longitude, "altitude_m": altitude_m, "min_elevation_deg": min_elevation_deg}
    start = at or datetime.now(timezone.utc)
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    start = start.astimezone(timezone.utc)
    try:
        passes = await compute.run(passes_for_station, await get_tle(satellite_id, source), station, start, hours, step_seconds)
        return {"satellite_id": satellite_id, "observer": station, "start_time": start.isoformat().replace("+00:00", "Z"), "hours": hours, "minimum_elevation_deg": station["min_elevation_deg"], "passes": passes}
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
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(502, "NASA Image Library is temporarily unavailable.") from exc


# Horizons covers small bodies from 1600 to 2500; the margin leaves room for the window loaded around each date.
FAR_YEARS = (1602, 2498)


def _utc(at: datetime | None) -> datetime:
    at = at or datetime.now(timezone.utc)
    if not FAR_YEARS[0] <= at.year < FAR_YEARS[1]:
        raise HTTPException(422, f"Far-space positions are only available from {FAR_YEARS[0]} to {FAR_YEARS[1]}.")
    return at.replace(tzinfo=timezone.utc) if at.tzinfo is None else at.astimezone(timezone.utc)


def _uncached_if_incomplete(response: Response, images: dict) -> dict:
    """Keep browsers from holding on to an image list for a day when one of its sources failed to answer."""
    if images.pop("incomplete", False):
        response.headers["Cache-Control"] = "no-store"
    return images


def _without_ephemeris(entries: list[dict], center: str, ref_plane: str, step: str) -> list[dict]:
    """Leave out craft the weekly job found no ephemeris for, since every view of them would fail."""
    missing = horizons_service.precomputed_no_ephemeris()
    return [entry for entry in entries if horizons_service.series_key(entry["id"], center, ref_plane, step) not in missing]


async def _lagrange_entry(spacecraft_id: int) -> dict:
    """The registry entry of an L1/L2 spacecraft; other Horizons IDs get a 404 instead of a live Horizons query."""
    registry, status = await lagrange_service.get_registry()
    if registry is None:
        raise HTTPException(503, "The far-spacecraft list is still being built. Try again in a few minutes.")
    entry = next((item for item in lagrange_service.lagrange_entries(registry) if item["id"] == spacecraft_id), None)
    if not entry:
        raise HTTPException(404, "Spacecraft is not near L1 or L2.")
    return entry


async def _deep_entry(spacecraft_id: int) -> dict:
    """The registry entry of a deep-space spacecraft or planet orbiter, as _lagrange_entry."""
    registry, _ = await lagrange_service.get_registry()
    if registry is None:
        raise HTTPException(503, "The far-spacecraft list is still being built. Try again in a few minutes.")
    entry = next((item for item in _deep_space_entries(registry) if item["id"] == spacecraft_id), None)
    if not entry:
        raise HTTPException(404, "Spacecraft is not classified as deep space.")
    return entry


@app.get("/api/lagrange/spacecraft")
async def lagrange_spacecraft(class_: Literal["L1", "L2"] | None = Query(None, alias="class")):
    registry, status = await lagrange_service.get_registry()
    entries = await far_distances.lagrange_now(lagrange_service.lagrange_entries(registry, class_), _utc(None))
    return {**status, "spacecraft": _without_ephemeris(entries, horizons_service.GEOCENTRIC, "FRAME", "1 h")}


@app.get("/api/lagrange/points")
async def lagrange_points(at: datetime | None = None):
    try:
        moment = _utc(at)
        return await compute.shared_answer(("points", moment.date()), FAR_SECONDS, lambda: lagrange_service.points_trajectory(moment))
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no positions for this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc


@app.get("/api/lagrange/spacecraft/{spacecraft_id}")
async def lagrange_spacecraft_detail(spacecraft_id: int, at: datetime | None = None, window_at: datetime | None = None):
    entry = await _lagrange_entry(spacecraft_id)
    try:
        metrics = await lagrange_service.spacecraft_metrics(spacecraft_id, _utc(at), _utc(window_at) if window_at else None)
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no ephemeris for this spacecraft at this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc
    metadata = None
    metadata_message = None
    if entry.get("cospar_id"):
        try:
            metadata = await get_discos_metadata_by_cospar(entry["cospar_id"])
        except RuntimeError as exc:
            metadata_message = str(exc)
        except httpx.HTTPError:
            metadata_message = "ESA DISCOSweb metadata is temporarily unavailable."
    else:
        metadata_message = "This spacecraft has no known COSPAR ID, so ESA metadata cannot be matched."
    return {**entry, "metrics": metrics, "discos": metadata, "discos_message": metadata_message, "source": "JPL Horizons ephemeris"}


@app.get("/api/lagrange/spacecraft/{spacecraft_id}/trajectory")
async def lagrange_trajectory(spacecraft_id: int, at: datetime | None = None):
    await _lagrange_entry(spacecraft_id)
    try:
        return await lagrange_service.spacecraft_trajectory(spacecraft_id, _utc(at))
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no ephemeris for this spacecraft at this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc


@app.get("/api/lagrange/halo")
async def lagrange_halo(libr: int = Query(ge=1, le=2)):
    try:
        return await get_halo(libr)
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(503, "The JPL periodic orbit catalog is temporarily unavailable.") from exc


def _deep_space_entries(registry: dict | None) -> list[dict]:
    if not registry:
        return []
    return [
        {**entry, "surface": surface_craft.surface_kind(entry)} for entry in registry["spacecraft"]
        if (entry.get("classification") == "deep-space" or str(entry.get("classification", "")).startswith("planet-orbiter:"))
        and not entry.get("excluded") and entry["id"] not in lagrange_service.EXCLUDE_IDS
    ]


@app.get("/api/deep-space/spacecraft")
async def deep_space_spacecraft():
    registry, status = await lagrange_service.get_registry()
    entries = _without_ephemeris(_deep_space_entries(registry), horizons_service.HELIOCENTRIC, "ECLIPTIC", "1 d")
    return {**status, "spacecraft": await far_distances.deep_now(entries, _utc(None))}


@app.get("/api/deep-space/spacecraft/{spacecraft_id}")
async def deep_space_spacecraft_detail(spacecraft_id: int, at: datetime | None = None, window_at: datetime | None = None):
    entry = await _deep_entry(spacecraft_id)
    try:
        metrics = await deep_space_service.spacecraft_metrics(
            spacecraft_id, entry["classification"], _utc(at), _utc(window_at) if window_at else None, entry["surface"],
        )
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no ephemeris for this spacecraft at this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc
    metadata = None
    metadata_message = None
    if entry.get("cospar_id"):
        try:
            metadata = await get_discos_metadata_by_cospar(entry["cospar_id"])
        except RuntimeError as exc:
            metadata_message = str(exc)
        except httpx.HTTPError:
            metadata_message = "ESA DISCOSweb metadata is temporarily unavailable."
    else:
        metadata_message = "This spacecraft has no known COSPAR ID, so ESA metadata cannot be matched."
    return {**entry, "metrics": metrics, "discos": metadata, "discos_message": metadata_message, "source": "JPL Horizons ephemeris"}


@app.get("/api/deep-space/spacecraft/{spacecraft_id}/trajectory")
async def deep_space_trajectory(spacecraft_id: int, at: datetime | None = None):
    await _deep_entry(spacecraft_id)
    try:
        return await deep_space_service.spacecraft_trajectory(spacecraft_id, _utc(at))
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no ephemeris for this spacecraft at this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc


@app.get("/api/deep-space/spacecraft/{spacecraft_id}/flybys")
async def deep_space_flybys(spacecraft_id: int, at: datetime | None = None):
    """A cruise spacecraft's close passes by planets, finely sampled around each closest approach."""
    registry, _ = await lagrange_service.get_registry()
    entry = next((item for item in _deep_space_entries(registry) if item["id"] == spacecraft_id), None)
    if not entry or entry["classification"] != "deep-space":
        raise HTTPException(404, "Spacecraft is not cruising in deep space.")
    try:
        return await deep_space_service.flybys(spacecraft_id, _utc(at))
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no ephemeris for this spacecraft at this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc


@app.get("/api/deep-space/spacecraft/{spacecraft_id}/local-trajectory")
async def deep_space_local_trajectory(spacecraft_id: int, at: datetime | None = None):
    """A planet orbiter's path relative to its planet's centre, sampled finely enough to follow its orbit.

    For a rover or lander this is its fixed spot on the planet instead (see surface_position).
    """
    registry, _ = await lagrange_service.get_registry()
    entry = next((item for item in _deep_space_entries(registry) if item["id"] == spacecraft_id), None)
    if not entry or not entry["classification"].startswith("planet-orbiter:"):
        raise HTTPException(404, "Spacecraft is not orbiting a planet.")
    planet = entry["classification"].split(":", 1)[1]
    if planet not in deep_space_service.PLANET_BY_KEY:
        raise HTTPException(404, "Spacecraft is not orbiting a known planet.")
    try:
        if entry["surface"] and planet in surface_craft.ROTATION:
            return await deep_space_service.surface_position(spacecraft_id, planet, entry["surface"], _utc(at))
        return await deep_space_service.local_trajectory(spacecraft_id, planet, _utc(at))
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no ephemeris for this spacecraft at this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc


def _far_entry(registry: dict | None, spacecraft_id: int) -> dict:
    entry = lagrange_service.find_entry(registry, spacecraft_id)
    if not entry or entry.get("excluded") or spacecraft_id in lagrange_service.EXCLUDE_IDS:
        raise HTTPException(404, "Spacecraft is not in the far-spacecraft registry.")
    return entry


@app.get("/api/far/spacecraft/{spacecraft_id}/mission-summary")
async def far_spacecraft_mission_summary(spacecraft_id: int):
    """Wikipedia summary for an L1/L2 or deep-space spacecraft, matched by its COSPAR ID."""
    registry, _ = await lagrange_service.get_registry()
    entry = _far_entry(registry, spacecraft_id)
    try:
        return await get_mission_summary(None, entry.get("cospar_id"), FAR_ARTICLES.get(spacecraft_id))
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
        raise HTTPException(502, "Spacecraft mission summary is temporarily unavailable.") from exc


@app.get("/api/far/spacecraft/{spacecraft_id}/images")
async def far_spacecraft_images(spacecraft_id: int, response: Response):
    """Photos of an L1/L2 or deep-space spacecraft and mission images, from NASA and Wikimedia Commons."""
    registry, _ = await lagrange_service.get_registry()
    entry = _far_entry(registry, spacecraft_id)
    try:
        return _uncached_if_incomplete(response, await get_satellite_images(spacecraft_id, entry["name"].strip(), "horizons", None, direct_imagery=False, cospar_id=entry.get("cospar_id")))
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(502, "Spacecraft images are temporarily unavailable.") from exc


@app.get("/api/far/sites/images")
async def landing_site_images(response: Response, name: str = Query(min_length=2, max_length=48, pattern=r"^[\w ’'().-]+$")):
    """Photos of a lander or rover at a fixed landing site (the frontend's site list), from NASA and Wikimedia Commons."""
    aliases = site_aliases(name)
    if not aliases:
        raise HTTPException(422, "Landing site name is empty.")
    try:
        return _uncached_if_incomplete(response, await get_satellite_images(0, name, "site", None, direct_imagery=False, aliases=aliases))
    except (httpx.HTTPError, ValueError, RuntimeError) as exc:
        raise HTTPException(502, "Landing site images are temporarily unavailable.") from exc


@app.get("/api/deep-space/planets")
async def deep_space_planets(at: datetime | None = None):
    try:
        moment = _utc(at)
        return await compute.shared_answer(("planets", moment.date()), FAR_SECONDS, lambda: deep_space_service.planets_trajectory(moment))
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no positions for this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc


@app.get("/api/deep-space/dwarf-planets")
async def deep_space_dwarf_planets(at: datetime | None = None):
    """Ceres, Makemake and Eris (Pluto comes with the planets): daily positions around `at` and one full orbit each."""
    try:
        moment = _utc(at)
        return await compute.shared_answer(("dwarf-planets", moment.date()), FAR_SECONDS, lambda: deep_space_service.dwarf_planets(moment))
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no positions for this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc


@app.get("/api/deep-space/moons")
async def deep_space_moons(at: datetime | None = None, planet: Literal["mars", "jupiter", "saturn", "pluto"] | None = None):
    """The moons of Mars, Jupiter, Saturn and Pluto (or of one `planet`), planet-centred and sampled every 15 minutes to 6 hours around `at`."""
    try:
        return await moon_service.moons_trajectory(_utc(at), planet)
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no positions for this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc


@app.get("/api/deep-space/planets/orbits")
async def deep_space_planet_orbits():
    try:
        return await deep_space_service.planet_orbits()
    except NoEphemeris as exc:
        raise HTTPException(404, "Horizons has no positions for this time.") from exc
    except HorizonsUnavailable as exc:
        raise HTTPException(503, "JPL Horizons is temporarily unavailable.") from exc
