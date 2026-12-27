"""Generic JPL Horizons client: object list and state vectors, cached on the data volume.

Requests are sent one at a time with a minimum spacing, and a provider error starts a retry
cooldown, as for CelesTrak. Every vector query is cached per object and settings.
"""

import asyncio
import bisect
import hashlib
import json
import logging
import os
import re
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from app.services import github_jobs, source_health
from app.services.cache_store import read_cache, write_cache

logger = logging.getLogger(__name__)

HORIZONS_URL = os.getenv("HORIZONS_URL", "https://ssd.jpl.nasa.gov/api/horizons.api")
MIN_REQUEST_INTERVAL_SECONDS = float(os.getenv("HORIZONS_MIN_REQUEST_INTERVAL_SECONDS", "1"))
ERROR_COOLDOWN_SECONDS = int(os.getenv("HORIZONS_ERROR_COOLDOWN_SECONDS", "120"))
# One timeout is often a blip; only this many failures in a row start the cooldown.
FAILURES_BEFORE_COOLDOWN = int(os.getenv("HORIZONS_FAILURES_BEFORE_COOLDOWN", "3"))
CACHE_TTL_SECONDS = int(os.getenv("HORIZONS_CACHE_TTL_SECONDS", "86400"))
CACHE_DIR = Path(os.getenv("DATA_DIR", "/data")) / "horizons"

# Precomputed trajectories published by the weekly job; served before any live Horizons call.
PRECOMPUTED_PATH = Path(os.getenv("FAR_TRAJECTORIES_PATH", str(Path(os.getenv("DATA_DIR", "/data")) / "far_trajectories.json")))
PRECOMPUTED_URL = os.getenv("FAR_TRAJECTORIES_URL", "")
PRECOMPUTED_MAX_AGE_SECONDS = int(os.getenv("FAR_TRAJECTORIES_MAX_AGE_SECONDS", str(8 * 86400)))
# lagrange-registry.yml rebuilds the bundle on Mondays and Thursdays. Predicted orbits of some craft (IMAP, DSCOVR, Mars
# Reconnaissance Orbiter) reach only about two weeks ahead, so a skipped run would soon hide them.
PRECOMPUTED_REFRESH_AFTER_SECONDS = 3 * 86400
PRECOMPUTED_OVERDUE_SECONDS = int(4.5 * 86400)
PRECOMPUTED_CHECK_SECONDS = 3600
BUNDLE_WORKFLOW = os.getenv("FAR_TRAJECTORIES_WORKFLOW", "lagrange-registry.yml")

GEOCENTRIC = "500@399"
HELIOCENTRIC = "500@10"

_request_lock = asyncio.Lock()
_last_request_started = 0.0
_cooldown_until = 0.0
_consecutive_failures = 0
_cache_locks: dict[str, asyncio.Lock] = {}


class HorizonsUnavailable(RuntimeError):
    """Horizons could not be reached and no cached answer exists."""


class NoEphemeris(LookupError):
    """Horizons has no ephemeris for the object at the requested time."""


@dataclass
class HorizonsBody:
    id: int
    name: str
    cospar_id: str | None
    aliases: str


def _quote(value: str) -> str:
    return f"'{value}'"


async def _request(params: dict[str, str]) -> str:
    """Send one Horizons API request and return its text result."""
    global _last_request_started, _cooldown_until, _consecutive_failures
    async with _request_lock:
        now = time.monotonic()
        if now < _cooldown_until:
            raise HorizonsUnavailable("JPL Horizons is in its retry cooldown.")
        elapsed = now - _last_request_started
        if _last_request_started and elapsed < MIN_REQUEST_INTERVAL_SECONDS:
            await asyncio.sleep(MIN_REQUEST_INTERVAL_SECONDS - elapsed)
        _last_request_started = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=45, follow_redirects=True) as client:
                response = await client.get(HORIZONS_URL, params={"format": "json", **params})
            if response.status_code >= 500:
                response.raise_for_status()
            payload = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            _consecutive_failures += 1
            if _consecutive_failures >= FAILURES_BEFORE_COOLDOWN:
                _cooldown_until = time.monotonic() + ERROR_COOLDOWN_SECONDS
            logger.warning("Horizons request failed (%d in a row): %r", _consecutive_failures, exc)
            source_health.failed("horizons", source_health.describe(exc))
            raise HorizonsUnavailable("JPL Horizons is temporarily unavailable.") from exc
        _consecutive_failures = 0
    source_health.ok("horizons")
    if "error" in payload:
        raise NoEphemeris(str(payload["error"]))
    return str(payload.get("result", ""))


SPACECRAFT_LABEL = re.compile(r"\s*\(spac\w*\)?\s*$", re.IGNORECASE)
COSPAR = re.compile(r"^\d{4}-\d{3}[A-Z]{1,3}$")


def parse_major_bodies(text: str) -> list[HorizonsBody]:
    """Parse the fixed-width `COMMAND='MB'` listing and keep negative-ID spacecraft."""
    lines = text.splitlines()
    header = next((index for index, line in enumerate(lines) if line.strip().startswith("ID#")), None)
    if header is None or header + 1 >= len(lines):
        return []
    # Column widths come from the dashed ruler under the header.
    ruler = lines[header + 1]
    spans = [(match.start(), match.end()) for match in re.finditer(r"-+", ruler)]
    if len(spans) < 4:
        return []
    bodies = []
    for line in lines[header + 2:]:
        if not line.strip():
            if bodies:
                break
            continue
        id_text = line[:spans[0][1]].strip()
        if not re.fullmatch(r"-\d+", id_text):
            continue
        name = line[spans[1][0]:spans[2][0]].rstrip()
        designation = line[spans[2][0]:spans[3][0]].strip()
        aliases = line[spans[3][0]:].strip()
        if "(spac" not in name.lower():
            continue
        # Long names overflow into the designation column, e.g. "James Webb Space Telescope (spacecr2021-130A".
        overflow = re.search(r"(\d{4}-\d{3}[A-Z]{1,3})$", name)
        if overflow and not designation:
            designation = overflow.group(1)
            name = name[:overflow.start()]
        bodies.append(HorizonsBody(
            id=int(id_text),
            name=SPACECRAFT_LABEL.sub("", name).strip(),
            cospar_id=designation if COSPAR.fullmatch(designation) else None,
            aliases=aliases,
        ))
    return bodies


def parse_vectors(text: str) -> list[dict]:
    """Parse a CSV vector table (VEC_TABLE=2) between $$SOE and $$EOE."""
    if "$$SOE" not in text:
        message = next((line.strip() for line in text.splitlines() if "No ephemeris" in line), "")
        raise NoEphemeris(message or "Horizons returned no state vectors.")
    body = text.split("$$SOE", 1)[1].split("$$EOE", 1)[0]
    samples = []
    for line in body.strip().splitlines():
        fields = [field.strip() for field in line.split(",")]
        if len(fields) < 8:
            continue
        julian_date = float(fields[0])
        timestamp = datetime(2000, 1, 1, 12, tzinfo=timezone.utc) + timedelta(days=julian_date - 2451545.0)
        samples.append({
            "t": timestamp.isoformat().replace("+00:00", "Z"),
            "r": [float(value) for value in fields[2:5]],
            "v": [float(value) for value in fields[5:8]],
        })
    if not samples:
        raise NoEphemeris("Horizons returned an empty vector table.")
    return samples


COVERAGE_LIMIT = re.compile(r"(after|prior to) A\.D\. (\d{4}-[A-Z]{3}-\d{2} \d{2}:\d{2})", re.IGNORECASE)


def coverage_limit(message: str) -> tuple[str, datetime] | None:
    """Parse Horizons' "No ephemeris ... after/prior to A.D. 2027-FEB-01 23:50" into ("after"|"prior to", time)."""
    match = COVERAGE_LIMIT.search(message)
    if not match:
        return None
    limit = datetime.strptime(match.group(2).title(), "%Y-%b-%d %H:%M").replace(tzinfo=timezone.utc)
    return match.group(1).lower(), limit


def _vector_params(command: str, center: str, start: datetime, stop: datetime, step: str, ref_plane: str) -> dict[str, str]:
    return {
        "COMMAND": _quote(command),
        "EPHEM_TYPE": "VECTORS",
        "CENTER": _quote(center),
        "REF_PLANE": ref_plane,
        "REF_SYSTEM": "ICRF",
        "VEC_TABLE": "2",
        "OUT_UNITS": "KM-S",
        "CSV_FORMAT": "YES",
        "VEC_LABELS": "NO",
        "OBJ_DATA": "NO",
        # UT time tags keep the samples on the same clock as the rest of the app.
        "TIME_TYPE": "UT",
        "START_TIME": _quote(start.strftime("%Y-%m-%d %H:%M")),
        "STOP_TIME": _quote(stop.strftime("%Y-%m-%d %H:%M")),
        "STEP_SIZE": _quote(step),
    }


_precomputed: dict | None = None
_precomputed_checked = 0.0
_precomputed_lock = asyncio.Lock()
_bundle_etag: str | None = None
_bundle_task: asyncio.Task | None = None  # keeps the background check from being garbage-collected


def series_key(command: str | int, center: str, ref_plane: str, step: str) -> str:
    return f"{command}|{center}|{ref_plane}|{step}"


def _parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _bundle_age_seconds(bundle: dict) -> float:
    return (datetime.now(timezone.utc) - _parse_time(bundle["generated_at"])).total_seconds()


async def _precomputed_bundle() -> dict | None:
    """The precomputed trajectory bundle: from disk or FAR_TRAJECTORIES_URL at first, then kept in memory.

    Once it is a few days old a newer one is looked for in the background, so nobody waits for the download.
    """
    global _precomputed, _precomputed_checked, _bundle_task
    if _precomputed and _bundle_age_seconds(_precomputed) < PRECOMPUTED_REFRESH_AFTER_SECONDS:
        return _precomputed
    async with _precomputed_lock:
        pause = PRECOMPUTED_CHECK_SECONDS if _precomputed else 600
        if _precomputed_checked and time.monotonic() - _precomputed_checked < pause:
            return _precomputed
        _precomputed_checked = time.monotonic()
        if _precomputed is None:
            try:
                # Parse off the event loop: the file is ~10 MB and would otherwise stall every request.
                bundle = await asyncio.to_thread(lambda: json.loads(PRECOMPUTED_PATH.read_text(encoding="utf-8")))
                if _bundle_age_seconds(bundle) < PRECOMPUTED_MAX_AGE_SECONDS:
                    _precomputed = bundle
            except (OSError, ValueError, KeyError, TypeError):
                pass
        if not PRECOMPUTED_URL:
            return _precomputed
        if _precomputed is None:
            await _download_bundle()
        if _precomputed is not None and _bundle_age_seconds(_precomputed) >= PRECOMPUTED_REFRESH_AFTER_SECONDS:
            _bundle_task = asyncio.create_task(_renew_bundle())
        return _precomputed


async def _download_bundle() -> None:
    """Fetch the published bundle, unless it is still the one downloaded last time."""
    global _precomputed, _bundle_etag
    try:
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            response = await client.get(PRECOMPUTED_URL, headers={"If-None-Match": _bundle_etag} if _bundle_etag else {})
        if response.status_code == 304:
            return
        response.raise_for_status()
        bundle = await asyncio.to_thread(response.json)
        age = _bundle_age_seconds(bundle)
        _bundle_etag = response.headers.get("etag")
        if _precomputed is not None and age >= _bundle_age_seconds(_precomputed):
            return
        _precomputed = bundle
        try:
            PRECOMPUTED_PATH.parent.mkdir(parents=True, exist_ok=True)
            await asyncio.to_thread(PRECOMPUTED_PATH.write_bytes, response.content)
        except OSError:
            pass
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        logger.warning("Precomputed trajectories are unavailable: %r", exc)


async def _renew_bundle() -> None:
    """Look for a newer bundle; if the published one is overdue too, start the job that builds it."""
    global _precomputed_checked
    try:
        await _download_bundle()
        if _bundle_age_seconds(_precomputed) >= PRECOMPUTED_OVERDUE_SECONDS and await github_jobs.start(BUNDLE_WORKFLOW, unless_run_within=timedelta(hours=12)):
            # The job takes about 7 minutes: look again in 15 instead of waiting the full pause.
            _precomputed_checked = time.monotonic() - PRECOMPUTED_CHECK_SECONDS + 900
    except Exception as exc:  # noqa: BLE001 - a background check must never surface as an unhandled task error
        logger.warning("Renewing the precomputed trajectories failed: %r", exc)


def _from_bundle(bundle: dict, key: str, start: datetime, stop: datetime) -> dict | None:
    series = bundle.get("series", {}).get(key)
    if series is None:
        if key in bundle.get("no_ephemeris", []) and _parse_time(bundle["window_start"]) <= start and stop <= _parse_time(bundle["window_stop"]):
            raise NoEphemeris("Horizons has no ephemeris for this object in the precomputed window.")
        return None
    if not (_parse_time(series["start"]) <= start and stop <= _parse_time(series["stop"])):
        return None
    # Sample timestamps are parsed once per series, then windows are cut with a binary search.
    stamps = _series_stamps(series)
    low = bisect.bisect_left(stamps, start.timestamp())
    high = bisect.bisect_right(stamps, stop.timestamp())
    samples = [{"t": row[0], "r": row[1:4], "v": row[4:7]} for row in series["samples"][low:high]]
    if not samples:
        return None
    return {"fetched_at": bundle["generated_at"], "cache_stale": False, "precomputed": True, "samples": samples}


def _series_stamps(series: dict) -> list[float]:
    stamps = series.get("_stamps")
    if stamps is None:
        stamps = series["_stamps"] = [_parse_time(row[0]).timestamp() for row in series["samples"]]
    return stamps


async def precomputed_position(
    command: str | int, at: datetime, center: str, ref_plane: str, step: str, hermite: bool = False,
) -> list[float] | None:
    """Position (km) at `at`, interpolated from the precomputed bundle (linear, or cubic Hermite); None when it is not covered.

    Never calls Horizons, so it is cheap enough to run for every spacecraft in a list.
    """
    bundle = await _precomputed_bundle()
    series = bundle and bundle.get("series", {}).get(series_key(command, center, ref_plane, step))
    if not series or not series["samples"]:
        return None
    stamps = _series_stamps(series)
    moment = at.timestamp()
    if not stamps[0] <= moment <= stamps[-1]:
        return None
    high = min(bisect.bisect_left(stamps, moment), len(stamps) - 1)
    low = max(high - 1, 0)
    before, after = series["samples"][low], series["samples"][high]
    span = stamps[high] - stamps[low]
    if not span:
        return list(before[1:4])
    t = (moment - stamps[low]) / span
    if not hermite:
        return [before[axis] + (after[axis] - before[axis]) * t for axis in (1, 2, 3)]
    # Cubic Hermite with the sampled velocities, the same curve the frontend's interpolateHelio draws.
    h00, h10, h01, h11 = 2 * t**3 - 3 * t**2 + 1, t**3 - 2 * t**2 + t, -2 * t**3 + 3 * t**2, t**3 - t**2
    return [h00 * before[axis] + h10 * span * before[axis + 3] + h01 * after[axis] + h11 * span * after[axis + 3] for axis in (1, 2, 3)]


def precomputed_no_ephemeris() -> set[str]:
    """Series keys the weekly job found no ephemeris for (empty until the trajectory file is loaded)."""
    try:
        return set(_precomputed.get("no_ephemeris", [])) if _precomputed else set()
    except (AttributeError, TypeError):
        return set()


async def with_retries(call, attempts: int = 3, wait_seconds: float = 20):
    """Run `call()` again after a Horizons outage (waiting out any cooldown), for the weekly batch jobs.

    NoEphemeris is an answer, not an outage, so it is raised straight away.
    """
    for attempt in range(attempts):
        try:
            return await call()
        except HorizonsUnavailable:
            if attempt == attempts - 1:
                raise
            await asyncio.sleep(max(wait_seconds, _cooldown_until - time.monotonic()))


def trajectories_generated_at() -> datetime | None:
    """When the weekly trajectory file in use was built, if one is loaded."""
    try:
        return _parse_time(_precomputed["generated_at"]) if _precomputed else None
    except (KeyError, TypeError, ValueError):
        return None


async def warm_up() -> None:
    """Load the precomputed bundle at startup so the first far-spacecraft request does not pay for it."""
    try:
        await _precomputed_bundle()
    except Exception as exc:  # noqa: BLE001 - warm-up must never stop the app
        logger.warning("Precomputed trajectory warm-up failed: %r", exc)


async def _clamped_samples(command: str, center: str, start: datetime, stop: datetime, step: str, ref_plane: str) -> list[dict]:
    """Fetch samples, clamping the window to the ephemeris coverage when it runs past its start or end.

    Horizons reports only one side per error, so a window that overruns both the start (e.g. launch)
    and the end of a short ephemeris needs two clamps before it succeeds.
    """
    for _ in range(3):
        try:
            return parse_vectors(await _request(_vector_params(command, center, start, stop, step, ref_plane)))
        except NoEphemeris as exc:
            limit = coverage_limit(str(exc))
            if not limit:
                raise
            side, when = limit
            clamped_start = max(start, when + timedelta(minutes=10)) if side == "prior to" else start
            clamped_stop = min(stop, when - timedelta(minutes=10)) if side == "after" else stop
            if clamped_stop <= clamped_start or (clamped_start, clamped_stop) == (start, stop):
                raise
            start, stop = clamped_start, clamped_stop
    raise NoEphemeris("Horizons has no ephemeris for this object in the requested window.")


async def get_vectors(
    command: str | int,
    start: datetime,
    stop: datetime,
    step: str = "1 h",
    center: str = GEOCENTRIC,
    ref_plane: str = "FRAME",
    ttl_seconds: int = CACHE_TTL_SECONDS,
    use_precomputed: bool = True,
) -> dict:
    """State vectors for any Horizons object, cached per object and settings.

    `ref_plane` FRAME gives ICRF equatorial axes; ECLIPTIC gives ecliptic J2000 axes.
    Returns {"fetched_at", "cache_stale", "samples": [{"t", "r", "v"}]}; positions in km, velocities in km/s.
    """
    if use_precomputed:
        bundle = await _precomputed_bundle()
        hit = bundle and _from_bundle(bundle, series_key(command, center, ref_plane, step), start, stop)
        if hit:
            return hit
    params = _vector_params(str(command), center, start, stop, step, ref_plane)
    key = hashlib.sha256(repr(sorted(params.items())).encode()).hexdigest()[:24]
    path = CACHE_DIR / f"{str(command).replace('-', 'm')}_{key}.json"
    lock = _cache_locks.setdefault(key, asyncio.Lock())
    async with lock:
        cached = read_cache(path)
        now = datetime.now(timezone.utc)
        if cached and (now - cached[0]).total_seconds() < ttl_seconds:
            return {"fetched_at": cached[0].isoformat().replace("+00:00", "Z"), "cache_stale": False, **cached[1]}
        try:
            samples = await _clamped_samples(str(command), center, start, stop, step, ref_plane)
        except HorizonsUnavailable:
            if cached:
                return {"fetched_at": cached[0].isoformat().replace("+00:00", "Z"), "cache_stale": True, **cached[1]}
            raise
        value = {"samples": samples}
        write_cache(path, now, value)
        return {"fetched_at": now.isoformat().replace("+00:00", "Z"), "cache_stale": False, **value}


async def get_state(command: str | int, at: datetime, center: str = GEOCENTRIC) -> dict:
    """One state vector at `at` (rounded to the minute), uncached."""
    at = at.astimezone(timezone.utc).replace(second=0, microsecond=0)
    params = _vector_params(str(command), center, at, at + timedelta(minutes=1), "1 m", "FRAME")
    return parse_vectors(await _request(params))[0]


async def list_spacecraft() -> list[HorizonsBody]:
    return parse_major_bodies(await _request({"COMMAND": _quote("MB")}))
