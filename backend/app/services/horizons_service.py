"""Generic JPL Horizons client: object list and state vectors, cached on the data volume.

Requests are sent one at a time with a minimum spacing, and a provider error starts a retry
cooldown, as for CelesTrak. Every vector query is cached per object and settings.
"""

import asyncio
import hashlib
import logging
import os
import re
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from app.services.cache_store import read_cache, write_cache

logger = logging.getLogger(__name__)

HORIZONS_URL = os.getenv("HORIZONS_URL", "https://ssd.jpl.nasa.gov/api/horizons.api")
MIN_REQUEST_INTERVAL_SECONDS = float(os.getenv("HORIZONS_MIN_REQUEST_INTERVAL_SECONDS", "1"))
ERROR_COOLDOWN_SECONDS = int(os.getenv("HORIZONS_ERROR_COOLDOWN_SECONDS", "600"))
CACHE_TTL_SECONDS = int(os.getenv("HORIZONS_CACHE_TTL_SECONDS", "86400"))
CACHE_DIR = Path(os.getenv("DATA_DIR", "/data")) / "horizons"

GEOCENTRIC = "500@399"
HELIOCENTRIC = "500@10"

_request_lock = asyncio.Lock()
_last_request_started = 0.0
_cooldown_until = 0.0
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
    global _last_request_started, _cooldown_until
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
            _cooldown_until = time.monotonic() + ERROR_COOLDOWN_SECONDS
            logger.warning("Horizons request failed: %r", exc)
            raise HorizonsUnavailable("JPL Horizons is temporarily unavailable.") from exc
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


async def get_vectors(
    command: str | int,
    start: datetime,
    stop: datetime,
    step: str = "1 h",
    center: str = GEOCENTRIC,
    ref_plane: str = "FRAME",
    ttl_seconds: int = CACHE_TTL_SECONDS,
) -> dict:
    """State vectors for any Horizons object, cached per object and settings.

    `ref_plane` FRAME gives ICRF equatorial axes; ECLIPTIC gives ecliptic J2000 axes.
    Returns {"fetched_at", "cache_stale", "samples": [{"t", "r", "v"}]}; positions in km, velocities in km/s.
    """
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
            try:
                samples = parse_vectors(await _request(params))
            except NoEphemeris as exc:
                # Clamp to the ephemeris coverage when the window runs past its start or end.
                limit = coverage_limit(str(exc))
                if not limit:
                    raise
                side, when = limit
                clamped_start = max(start, when + timedelta(minutes=10)) if side == "prior to" else start
                clamped_stop = min(stop, when - timedelta(minutes=10)) if side == "after" else stop
                if clamped_stop <= clamped_start:
                    raise
                samples = parse_vectors(await _request(_vector_params(str(command), center, clamped_start, clamped_stop, step, ref_plane)))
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
