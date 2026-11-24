import asyncio
import json
import os
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

CELESTRAK_BASE = os.getenv("CELESTRAK_URL", "https://celestrak.org/NORAD/elements/gp.php")
CELESTRAK_GROUP = os.getenv("CELESTRAK_GROUP", "visual")
REFRESH_SECONDS = int(os.getenv("TLE_REFRESH_SECONDS", "7200"))
ERROR_COOLDOWN_SECONDS = int(os.getenv("TLE_ERROR_COOLDOWN_SECONDS", "3600"))
MIN_REQUEST_INTERVAL_SECONDS = float(os.getenv("TLE_MIN_REQUEST_INTERVAL_SECONDS", "2"))
STALE_AFTER_HOURS = float(os.getenv("TLE_STALE_AFTER_HOURS", "72"))
CACHE_PATH = Path(os.getenv("TLE_CACHE_PATH", str(Path(os.getenv("DATA_DIR", "/data")) / "tle_catalog.json")))


@dataclass
class TLE:
    name: str
    line1: str
    line2: str
    epoch: datetime
    is_demo: bool = False

    @property
    def norad_id(self) -> int:
        return int(self.line1[2:7])

    @property
    def age_hours(self) -> float:
        return round((datetime.now(timezone.utc) - self.epoch).total_seconds() / 3600, 1)

    @property
    def is_stale(self) -> bool:
        return self.age_hours >= STALE_AFTER_HOURS

    @property
    def category(self) -> str:
        period = 1440 / float(self.line2[52:63])
        eccentricity = int(self.line2[26:33]) / 10_000_000
        if eccentricity >= 0.25:
            return "HEO"
        if period < 128:
            return "LEO"
        if 1200 <= period <= 1700:
            return "GEO"
        return "MEO"


def _parse_epoch(line1: str) -> datetime:
    year = int(line1[18:20])
    day = float(line1[20:32])
    year += 2000 if year < 57 else 1900
    return datetime(year, 1, 1, tzinfo=timezone.utc) + timedelta(days=day - 1)


def _make_demo_tles() -> list[TLE]:
    """Use recognizable real LEO identities with fixed sample TLEs for offline UI use."""
    # Sample records retrieved from SatNOGS DB on 2026-11-24. These are fixtures,
    # not refreshed telemetry; their epoch age is deliberately shown in the UI.
    records = [
        ("ISS (ZARYA)", "1 25544U 98067A   26327.91294508  .00005691  00000-0  10921-3 0  9995", "2 25544  51.6322 229.6520 0007379  58.6021 301.5689 15.49568558596519"),
        ("NOAA 19", "1 33591U 09005A   26328.45232229  .00000018  00000-0  33676-4 0  9993", "2 33591  98.9365  39.3042 0012830 298.6323  61.3559 14.13495353917128"),
        ("LANDSAT 9", "1 49260U 21088A   26327.64768256  .00000196  00000-0  53548-4 0  9999", "2 49260  98.2119  35.7432 0000989  95.0366 265.0945 14.57118819274225"),
        ("TERRA", "1 25994U 99068A   26328.04816719  .00000215  00000-0  52646-4 0  9993", "2 25994  97.9251  11.0857 0003623  88.9561 294.7094 14.61203971432959"),
        ("CARTOSAT 2A", "1 32783U 08021A   26328.55605240  .00000833  00000-0  11837-3 0  9999", "2 32783  97.7438  11.6215 0010829 315.7101  44.3244 14.79394645  2529"),
    ]
    return [TLE(name, line1, line2, _parse_epoch(line1), is_demo=True) for name, line1, line2 in records]


DEMO_TLES = _make_demo_tles()
_catalog: list[TLE] = DEMO_TLES.copy()
_catalog_loaded_at: datetime | None = None
_cache_by_id: dict[int, TLE] = {item.norad_id: item for item in DEMO_TLES}
_catalog_lock = asyncio.Lock()
_fetch_lock = asyncio.Lock()
_tle_locks: dict[int, asyncio.Lock] = {}
_target_retry_after: dict[int, datetime] = {}
_last_fetch_error_at: datetime | None = None
_last_fetch_error: Exception | None = None
_last_request_started = 0.0
_disk_cache_loaded = False


def _parse_tle_blocks(body: str) -> list[TLE]:
    lines = [line.rstrip() for line in body.splitlines() if line.strip()]
    parsed: list[TLE] = []
    index = 0
    while index + 2 < len(lines):
        if lines[index].startswith("1 "):
            name, line1, line2 = f"NORAD {lines[index][2:7].strip()}", lines[index], lines[index + 1]
            index += 2
        else:
            name, line1, line2 = lines[index].strip(), lines[index + 1], lines[index + 2]
            index += 3
        if line1.startswith("1 ") and line2.startswith("2 "):
            try:
                item = TLE(name, line1, line2, _parse_epoch(line1))
                parsed.append(item)
            except (ValueError, IndexError):
                continue
    return parsed


def _load_disk_cache() -> None:
    global _catalog, _catalog_loaded_at, _last_fetch_error_at, _disk_cache_loaded
    if _disk_cache_loaded:
        return
    _disk_cache_loaded = True
    try:
        payload = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        if payload.get("group") != CELESTRAK_GROUP:
            return
        cached: dict[int, TLE] = {}
        for record in payload.get("records", []):
            line1, line2 = record["line1"], record["line2"]
            if line1.startswith("1 ") and line2.startswith("2 "):
                item = TLE(record["name"], line1, line2, _parse_epoch(line1), bool(record.get("is_demo", False)))
                cached[item.norad_id] = item
        persisted_real = {norad_id: item for norad_id, item in cached.items() if not item.is_demo}
        _cache_by_id.update(persisted_real)
        _cache_by_id.update({item.norad_id: item for item in DEMO_TLES if item.norad_id not in _cache_by_id})
        catalog_ids = set(payload.get("catalog_ids", persisted_real.keys()))
        cached_catalog = [item for norad_id, item in persisted_real.items() if norad_id in catalog_ids]
        known_ids = {item.norad_id for item in cached_catalog}
        _catalog = cached_catalog + [item for item in DEMO_TLES if item.norad_id not in known_ids]
        fetched_at = payload.get("fetched_at")
        _catalog_loaded_at = datetime.fromisoformat(fetched_at) if fetched_at else None
        if _catalog_loaded_at and _catalog_loaded_at.tzinfo is None:
            _catalog_loaded_at = _catalog_loaded_at.replace(tzinfo=timezone.utc)
        retry_at = payload.get("last_fetch_error_at")
        _last_fetch_error_at = datetime.fromisoformat(retry_at) if retry_at else None
        if _last_fetch_error_at and _last_fetch_error_at.tzinfo is None:
            _last_fetch_error_at = _last_fetch_error_at.replace(tzinfo=timezone.utc)
    except FileNotFoundError:
        return
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError):
        return


def _save_disk_cache() -> None:
    try:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "version": 1,
            "group": CELESTRAK_GROUP,
            "fetched_at": _catalog_loaded_at.isoformat() if _catalog_loaded_at else None,
            "last_fetch_error_at": _last_fetch_error_at.isoformat() if _last_fetch_error_at else None,
            "catalog_ids": [item.norad_id for item in _catalog],
            "records": [
                {"name": item.name, "line1": item.line1, "line2": item.line2, "is_demo": item.is_demo}
                for item in _cache_by_id.values()
            ],
        }
        temporary_path = CACHE_PATH.with_suffix(CACHE_PATH.suffix + ".tmp")
        temporary_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
        os.replace(temporary_path, CACHE_PATH)
    except OSError:
        return


async def _fetch(url: str, params: dict[str, str]) -> str:
    global _last_request_started
    async with _fetch_lock:
        elapsed = time.monotonic() - _last_request_started
        if _last_request_started and elapsed < MIN_REQUEST_INTERVAL_SECONDS:
            await asyncio.sleep(MIN_REQUEST_INTERVAL_SECONDS - elapsed)
        _last_request_started = time.monotonic()
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
            response = await client.get(url, params=params)
            response.raise_for_status()
            return response.text


async def get_catalog(source: str = "auto") -> list[TLE]:
    global _catalog, _catalog_loaded_at, _last_fetch_error_at, _last_fetch_error
    if source == "sample":
        return DEMO_TLES.copy()
    now = datetime.now(timezone.utc)
    async with _catalog_lock:
        _load_disk_cache()
        if _catalog_loaded_at and (now - _catalog_loaded_at).total_seconds() < REFRESH_SECONDS:
            real_catalog = [item for item in _catalog if not item.is_demo]
            if source != "celestrak" or real_catalog:
                return real_catalog if source == "celestrak" else _catalog
        if _last_fetch_error_at and (now - _last_fetch_error_at).total_seconds() < ERROR_COOLDOWN_SECONDS:
            real_catalog = [item for item in _catalog if not item.is_demo]
            if source == "celestrak":
                if real_catalog:
                    return real_catalog
                raise RuntimeError("CelesTrak data is unavailable; try Auto or Sample mode.") from _last_fetch_error
            return _catalog or DEMO_TLES
        try:
            body = await _fetch(CELESTRAK_BASE, {"GROUP": CELESTRAK_GROUP, "FORMAT": "TLE"})
            fresh = _parse_tle_blocks(body)
            if not fresh:
                raise ValueError("CelesTrak returned an empty satellite catalogue.")
        except (httpx.HTTPError, ValueError) as exc:
            _last_fetch_error_at = now
            _last_fetch_error = exc
            _save_disk_cache()
            if source == "celestrak":
                real_catalog = [item for item in _catalog if not item.is_demo]
                if real_catalog:
                    return real_catalog
                raise RuntimeError("CelesTrak data is unavailable; try Auto or Sample mode.") from exc
            if _catalog:
                return _catalog
            raise
        _catalog = fresh + [item for item in DEMO_TLES if item.norad_id not in {tle.norad_id for tle in fresh}]
        _cache_by_id.update({item.norad_id: item for item in fresh})
        _cache_by_id.update({item.norad_id: item for item in DEMO_TLES if item.norad_id not in _cache_by_id})
        _catalog_loaded_at = now
        _last_fetch_error_at = None
        _last_fetch_error = None
        _save_disk_cache()
        return [item for item in fresh if not item.is_demo] if source == "celestrak" else _catalog


async def get_tle(norad_id: int, source: str = "auto") -> TLE:
    if source == "sample":
        sample = next((item for item in DEMO_TLES if item.norad_id == norad_id), None)
        if sample:
            return sample
        raise LookupError(f"No sample TLE found for NORAD {norad_id}.")
    lock = _tle_locks.setdefault(norad_id, asyncio.Lock())
    async with lock:
        cached = _cache_by_id.get(norad_id)
        if cached and ((source != "celestrak" and cached.is_demo) or (not cached.is_demo and cached.age_hours < REFRESH_SECONDS / 3600)):
            return cached
        try:
            catalogue = await get_catalog(source)
            for item in catalogue:
                if item.norad_id == norad_id:
                    return item
        except (httpx.HTTPError, ValueError, RuntimeError):
            if cached and (source != "celestrak" or not cached.is_demo):
                return cached
            raise
        if cached:
            if source != "celestrak" or not cached.is_demo:
                return cached
        retry_after = _target_retry_after.get(norad_id)
        if retry_after and datetime.now(timezone.utc) < retry_after:
            raise RuntimeError("Orbital data provider is in its retry cooldown.")
        try:
            body = await _fetch(CELESTRAK_BASE, {"CATNR": str(norad_id), "FORMAT": "TLE"})
            matches = _parse_tle_blocks(body)
            if not matches:
                raise LookupError(f"No TLE found for NORAD {norad_id}.")
        except (httpx.HTTPError, LookupError) as exc:
            _target_retry_after[norad_id] = datetime.now(timezone.utc) + timedelta(seconds=ERROR_COOLDOWN_SECONDS)
            if cached and (source != "celestrak" or not cached.is_demo):
                return cached
            raise
        _target_retry_after.pop(norad_id, None)
        _cache_by_id[norad_id] = matches[0]
        _save_disk_cache()
        return matches[0]


async def get_iss_tle() -> TLE:
    return await get_tle(25544)
