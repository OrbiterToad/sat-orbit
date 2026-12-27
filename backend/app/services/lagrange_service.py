"""Sun–Earth L1/L2 spacecraft: dynamic discovery from Horizons, frame transform and metrics.

Rotating frame ("Sun–Earth rotating"): origin at Earth's centre, x from the Sun towards Earth,
z along Earth's orbit normal, y completing the right-handed set. Units are km. In this frame
L1 sits near x ≈ −1.5 million km and L2 near x ≈ +1.5 million km.
"""

import asyncio
import json
import logging
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import numpy as np

from app.services import horizons_service
from app.services.horizons_service import HorizonsUnavailable, NoEphemeris
from app.services.interpolation import hermite

logger = logging.getLogger(__name__)

DATA_DIR = Path(os.getenv("DATA_DIR", "/data"))
REGISTRY_PATH = Path(os.getenv("LAGRANGE_REGISTRY_PATH", str(DATA_DIR / "lagrange_registry.json")))
REGISTRY_URL = os.getenv("LAGRANGE_REGISTRY_URL", "")
REGISTRY_MAX_AGE_SECONDS = int(os.getenv("LAGRANGE_REGISTRY_MAX_AGE_SECONDS", str(7 * 86400)))
# The published registry is rebuilt twice a week. Once ours is this old, look for a newer one, at most hourly.
REGISTRY_REFRESH_AFTER_SECONDS = 3 * 86400
REGISTRY_CHECK_SECONDS = 3600
# Building the registry here takes ~260 Horizons requests, which hold up every far view for minutes. With a published
# registry that is the last resort, for when it has not been rebuilt for this many times its maximum age.
SELF_DISCOVERY_AGE_FACTOR = 3
DISCOVERY_RETRY_SECONDS = 1800
# A spacecraft within this distance of L1 or L2 is classified as orbiting that point.
LAGRANGE_RADIUS_KM = float(os.getenv("LAGRANGE_POINT_RADIUS_KM", "1000000"))
# Outside the L1/L2 neighbourhoods, anything closer to Earth than this is "earth-moon".
EARTH_MOON_RADIUS_KM = float(os.getenv("LAGRANGE_EARTH_MOON_RADIUS_KM", "1000000"))
EXCLUDE_IDS = {
    int(value) for value in os.getenv("LAGRANGE_EXCLUDE_IDS", "").replace(" ", "").split(",") if value.strip()
}
WINDOW_DAYS = int(os.getenv("LAGRANGE_WINDOW_DAYS", "60"))
SUN_ID = "10"
POINT_IDS = {"L1": "31", "L2": "32"}  # Horizons SEMB-L1 and SEMB-L2
CLASSES = ("L1", "L2", "earth-moon", "planet-orbiter:<planet>", "deep-space", "no-current-data")
REGISTRY_VERSION = 2

# Horizons lists no COSPAR ID for IMAP and a wrong one for these two: 2014-076K was never catalogued, and 2022-156F
# is a piece of Artemis I debris. IDs checked in GCAT; it has none for BioSentinel, so no ESA record is looked up.
COSPAR_CORRECTIONS = {-43: "2025-215A", -37: "2014-076A", -70007: None}

_registry: dict | None = None
_discovery_task: asyncio.Task | None = None
_discovery_progress: dict = {"checked": 0, "total": 0}
_registry_lock = asyncio.Lock()
_next_registry_check = 0.0
_next_discovery = 0.0


def rotating_axes(sun_r: np.ndarray, sun_v: np.ndarray) -> np.ndarray:
    """Rows are the rotating frame's x, y, z axes in the input (inertial) frame.

    `sun_r`, `sun_v` are the Sun's geocentric position and velocity. Earth relative to the
    Sun is the negative of both, so x = −sun_r and z ∥ (−sun_r) × (−sun_v) = sun_r × sun_v.
    """
    x = -sun_r / np.linalg.norm(sun_r)
    z = np.cross(sun_r, sun_v)
    z /= np.linalg.norm(z)
    y = np.cross(z, x)
    return np.vstack([x, y, z])


def to_rotating(positions: np.ndarray, sun_r: np.ndarray, sun_v: np.ndarray) -> np.ndarray:
    """Rotate geocentric inertial positions (N×3, or 3) into the Sun–Earth rotating frame."""
    if positions.ndim == 1:
        return rotating_axes(sun_r, sun_v) @ positions
    x = -sun_r / np.linalg.norm(sun_r, axis=1, keepdims=True)
    z = np.cross(sun_r, sun_v)
    z /= np.linalg.norm(z, axis=1, keepdims=True)
    y = np.cross(z, x)
    return np.column_stack([(x * positions).sum(1), (y * positions).sum(1), (z * positions).sum(1)])


def classify(spacecraft_km: np.ndarray, l1_km: np.ndarray, l2_km: np.ndarray) -> tuple[str, float]:
    """Classify a geocentric position; returns the class and the distance to the matching point (or Earth)."""
    distance_l1 = float(np.linalg.norm(spacecraft_km - l1_km))
    distance_l2 = float(np.linalg.norm(spacecraft_km - l2_km))
    if min(distance_l1, distance_l2) <= LAGRANGE_RADIUS_KM:
        return ("L1", distance_l1) if distance_l1 <= distance_l2 else ("L2", distance_l2)
    distance_earth = float(np.linalg.norm(spacecraft_km))
    if distance_earth <= EARTH_MOON_RADIUS_KM:
        return "earth-moon", distance_earth
    return "deep-space", distance_earth


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


async def discover(progress: dict | None = None) -> dict:
    """Build the registry: every Horizons spacecraft, classified by its current position."""
    now = _utc_now().replace(second=0, microsecond=0)
    # A single Horizons timeout used to abort the whole weekly run; each call is retried after a pause.
    retry = horizons_service.with_retries
    bodies = await retry(horizons_service.list_spacecraft)
    from app.services.deep_space_service import planet_distance, planet_states_geocentric
    from app.services.surface_craft import near_surface

    points = {
        name: np.array((await retry(lambda body_id=body_id: horizons_service.get_state(body_id, now)))["r"])
        for name, body_id in POINT_IDS.items()
    }
    planets = await planet_states_geocentric(now)
    entries = []
    if progress is not None:
        progress.update(checked=0, total=len(bodies))
    for body in bodies:
        entry = {
            "id": body.id,
            "name": body.name,
            "cospar_id": body.cospar_id,
            "aliases": body.aliases,
            "excluded": body.id in EXCLUDE_IDS,
        }
        try:
            state = await retry(lambda: horizons_service.get_state(body.id, now))
            position = np.array(state["r"])
            classification, distance = classify(position, points["L1"], points["L2"])
            # Lunar orbiters sit inside the near-Earth range, so the Moon is checked for those too.
            if classification in ("deep-space", "earth-moon"):
                found = planet_distance(position, planets)
                if found:
                    classification = f"planet-orbiter:{found[0]}"
                    # Safety net for rovers and landers missing from surface_craft's known list.
                    if near_surface(found[0], found[1]):
                        entry["surface"] = "lander"
            entry.update(
                classification=classification,
                reference_distance_km=round(distance, 1),
                distance_from_earth_km=round(float(np.linalg.norm(position)), 1),
            )
        except NoEphemeris:
            entry.update(classification="no-current-data")
        entries.append(entry)
        if progress is not None:
            progress["checked"] += 1
    return {"version": REGISTRY_VERSION, "discovered_at": _iso(now), "spacecraft": entries}


def _registry_age_seconds(registry: dict) -> float:
    if registry.get("version", 1) < REGISTRY_VERSION:
        return float("inf")  # an older format lacks newer classes; treat it as due for rediscovery
    discovered = datetime.fromisoformat(registry["discovered_at"].replace("Z", "+00:00"))
    return (_utc_now() - discovered).total_seconds()


def _load_registry_file() -> dict | None:
    try:
        registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
        _registry_age_seconds(registry)
        return registry
    except (OSError, ValueError, KeyError, TypeError):
        return None


def save_registry(registry: dict) -> None:
    REGISTRY_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary = REGISTRY_PATH.with_suffix(".tmp")
    temporary.write_text(json.dumps(registry, indent=1), encoding="utf-8")
    os.replace(temporary, REGISTRY_PATH)


async def _fetch_published_registry() -> dict | None:
    if not REGISTRY_URL:
        return None
    try:
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
            response = await client.get(REGISTRY_URL)
            response.raise_for_status()
            registry = response.json()
        _registry_age_seconds(registry)
        return registry
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        logger.warning("Published Lagrange registry is unavailable: %r", exc)
        return None


async def _run_discovery() -> None:
    global _registry
    try:
        registry = await discover(_discovery_progress)
        save_registry(registry)
        _registry = registry
    except (HorizonsUnavailable, NoEphemeris, OSError) as exc:
        logger.warning("Lagrange discovery failed: %r", exc)


def _correct_cospar_ids(registry: dict) -> None:
    for entry in registry["spacecraft"]:
        if entry["id"] in COSPAR_CORRECTIONS:
            entry["cospar_id"] = COSPAR_CORRECTIONS[entry["id"]]


async def get_registry() -> tuple[dict | None, dict]:
    """Return the registry (possibly None while the first discovery runs) and a status dict."""
    global _registry, _discovery_task, _next_registry_check, _next_discovery
    async with _registry_lock:
        if _registry is None:
            _registry = _load_registry_file()
        old = _registry is None or _registry_age_seconds(_registry) > REGISTRY_REFRESH_AFTER_SECONDS
        if old and REGISTRY_URL and (_registry is None or time.monotonic() >= _next_registry_check):
            _next_registry_check = time.monotonic() + REGISTRY_CHECK_SECONDS
            published = await _fetch_published_registry()
            if published and (_registry is None or published["discovered_at"] > _registry["discovered_at"]):
                _registry = published
                try:
                    save_registry(published)
                except OSError:
                    pass
        limit = REGISTRY_MAX_AGE_SECONDS * (SELF_DISCOVERY_AGE_FACTOR if REGISTRY_URL else 1)
        stale = _registry is None or _registry_age_seconds(_registry) > limit
        if stale and time.monotonic() >= _next_discovery and (_discovery_task is None or _discovery_task.done()):
            _next_discovery = time.monotonic() + DISCOVERY_RETRY_SECONDS
            _discovery_task = asyncio.create_task(_run_discovery())
        discovering = _discovery_task is not None and not _discovery_task.done()
    if _registry:
        _correct_cospar_ids(_registry)
    status = {
        "status": "discovering" if discovering and _registry is None else "refreshing" if discovering else "ready",
        "discovered_at": _registry["discovered_at"] if _registry else None,
        "progress": dict(_discovery_progress) if discovering else None,
    }
    return _registry, status


def lagrange_entries(registry: dict | None, classification: str | None = None) -> list[dict]:
    if not registry:
        return []
    wanted = {classification} if classification else {"L1", "L2"}
    return [
        entry for entry in registry["spacecraft"]
        if entry.get("classification") in wanted and not entry.get("excluded") and entry["id"] not in EXCLUDE_IDS
    ]


def find_entry(registry: dict | None, spacecraft_id: int) -> dict | None:
    if not registry:
        return None
    return next((entry for entry in registry["spacecraft"] if entry["id"] == spacecraft_id), None)


def window_for(at: datetime) -> tuple[datetime, datetime]:
    """A day-aligned window around `at`, so nearby simulation times share one cached Horizons query."""
    day = at.astimezone(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return day - timedelta(days=WINDOW_DAYS), day + timedelta(days=WINDOW_DAYS)


async def _sun_and_points(start: datetime, stop: datetime) -> dict:
    sun = await horizons_service.get_vectors(SUN_ID, start, stop, "1 h")
    points = {name: await horizons_service.get_vectors(body_id, start, stop, "1 h") for name, body_id in POINT_IDS.items()}
    return {"sun": sun, **points}


def _arrays(vectors: dict) -> tuple[list[str], np.ndarray, np.ndarray]:
    samples = vectors["samples"]
    return [sample["t"] for sample in samples], np.array([s["r"] for s in samples]), np.array([s["v"] for s in samples])


def _aligned(times: list[str], reference_times: list[str], values: np.ndarray) -> np.ndarray:
    lookup = {time: index for index, time in enumerate(reference_times)}
    return np.array([values[lookup[time]] for time in times])


_computed: dict[tuple, dict] = {}


def _memo(key: tuple, fetched_at: str, value: dict | None = None) -> dict | None:
    """Keep computed rotating-frame results per window, keyed by their source fetch time."""
    if value is not None:
        if len(_computed) > 64:
            _computed.clear()
        _computed[key] = {"fetched_at": fetched_at, "value": value}
        return value
    hit = _computed.get(key)
    return hit["value"] if hit and hit["fetched_at"] == fetched_at else None


async def points_trajectory(at: datetime) -> dict:
    start, stop = window_for(at)
    sun = await horizons_service.get_vectors(SUN_ID, start, stop, "1 h")
    cached = _memo(("points", start), sun["fetched_at"])
    if cached:
        return cached
    vectors = await _sun_and_points(start, stop)
    sun_times, sun_r, sun_v = _arrays(vectors["sun"])
    result = {"start": _iso(start), "end": _iso(stop), "step_seconds": 3600, "fetched_at": vectors["sun"]["fetched_at"], "points": {}}
    for name in POINT_IDS:
        times, positions, _ = _arrays(vectors[name])
        rotating = to_rotating(positions, _aligned(times, sun_times, sun_r), _aligned(times, sun_times, sun_v))
        result["points"][name] = {"times": times, "rotating_km": np.round(rotating, 1).tolist()}
    return _memo(("points", start), sun["fetched_at"], result)


async def spacecraft_trajectory(spacecraft_id: int, at: datetime) -> dict:
    start, stop = window_for(at)
    vectors = await horizons_service.get_vectors(spacecraft_id, start, stop, "1 h")
    sun = await horizons_service.get_vectors(SUN_ID, start, stop, "1 h")
    sun_times, sun_r, sun_v = _arrays(sun)
    times, positions, velocities = _arrays(vectors)
    # A craft whose ephemeris starts at launch isn't sampled on the hour like the Sun, so the Sun is placed at its times.
    stamps, sun_stamps = _stamps(times), _stamps(sun_times)
    keep = [index for index, stamp in enumerate(stamps) if sun_stamps[0] <= stamp <= sun_stamps[-1]]
    if not keep:
        raise NoEphemeris("No Horizons samples in this window.")
    times = [times[index] for index in keep]
    positions, velocities = positions[keep], velocities[keep]
    sun_r, sun_v = hermite(sun_stamps, sun_r, sun_v, [stamps[index] for index in keep])
    rotating = to_rotating(positions, sun_r, sun_v)
    return {
        "id": spacecraft_id,
        "start": _iso(start),
        "end": _iso(stop),
        "step_seconds": 3600,
        "frame": "sun-earth-rotating",
        "source": "JPL Horizons ephemeris",
        "fetched_at": vectors["fetched_at"],
        "cache_stale": vectors["cache_stale"],
        "times": times,
        "rotating_km": np.round(rotating, 1).tolist(),
        "speed_km_s": np.round(np.linalg.norm(velocities, axis=1), 4).tolist(),
    }


def _stamps(times: list[str]) -> list[float]:
    return [datetime.fromisoformat(time.replace("Z", "+00:00")).timestamp() for time in times]


def _interpolate(times: list[str], values: np.ndarray, at: datetime) -> np.ndarray:
    stamps = np.array(_stamps(times))
    target = at.timestamp()
    return np.array([np.interp(target, stamps, values[:, axis]) for axis in range(values.shape[1])])


async def spacecraft_metrics(spacecraft_id: int, at: datetime, window_at: datetime | None = None) -> dict:
    # Reuse the trajectory window the map already loaded (window_at), so no extra Horizons queries are needed,
    # unless `at` falls outside it: the samples would then be clamped to the window's edge.
    if window_at is not None:
        start, stop = window_for(window_at)
        if not start <= at <= stop:
            window_at = None
    trajectory = await spacecraft_trajectory(spacecraft_id, window_at or at)
    points = await points_trajectory(window_at or at)
    rotating = np.array(trajectory["rotating_km"])
    position = _interpolate(trajectory["times"], rotating, at)
    speed = float(_interpolate(trajectory["times"], np.array(trajectory["speed_km_s"])[:, None], at)[0])
    l1 = _interpolate(points["points"]["L1"]["times"], np.array(points["points"]["L1"]["rotating_km"]), at)
    l2 = _interpolate(points["points"]["L2"]["times"], np.array(points["points"]["L2"]["rotating_km"]), at)
    nearest = l1 if np.linalg.norm(position - l1) <= np.linalg.norm(position - l2) else l2
    offsets = rotating - nearest
    extent = np.ptp(offsets, axis=0)
    # Before its first or after its last sample the craft's place is unknown; the size of its path still stands.
    first, last = _stamps([trajectory["times"][0], trajectory["times"][-1]])
    known = first <= at.timestamp() <= last
    return {
        "at": _iso(at),
        "rotating_km": np.round(position, 1).tolist() if known else None,
        "distance_from_earth_km": round(float(np.linalg.norm(position)), 1) if known else None,
        "distance_from_l1_km": round(float(np.linalg.norm(position - l1)), 1) if known else None,
        "distance_from_l2_km": round(float(np.linalg.norm(position - l2)), 1) if known else None,
        "speed_km_s": round(speed, 4) if known else None,
        # Size of the path around its nearest point over the ±window, along each rotating axis.
        "orbit_extent_km": {axis: round(float(value), 0) for axis, value in zip("xyz", extent)},
        "window": {"start": trajectory["start"], "end": trajectory["end"]},
        "fetched_at": trajectory["fetched_at"],
        "cache_stale": trajectory["cache_stale"],
    }
