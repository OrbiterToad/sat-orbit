import asyncio
import base64
import csv
import io
import json
import logging
import os
import re
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

import httpx
from sgp4 import omm
from sgp4.alpha5 import from_alpha5
from sgp4.api import Satrec
from sgp4.exporter import export_tle

from app.services import source_health
from app.services.orbit_classification import object_kind, orbit_tags

logger = logging.getLogger(__name__)
MOLNIYA_SPACECRAFT = re.compile(r"MOLNIYA\s+\d[T]?[- ]\d+[A-Z]?", re.IGNORECASE)

CELESTRAK_BASE = os.getenv("CELESTRAK_URL", "https://celestrak.org/NORAD/elements/gp.php")
CELESTRAK_GROUP = os.getenv("CELESTRAK_GROUP", "visual")
CELESTRAK_GROUPS = tuple(dict.fromkeys(
    group.strip().lower()
    for group in ",".join((
        CELESTRAK_GROUP,
        os.getenv("CELESTRAK_EXTRA_GROUPS", "gps-ops,geo,gpz-plus"),
        # Groups behind the mission collections (weather, Earth observation, navigation, stations, science).
        os.getenv("CELESTRAK_MISSION_GROUPS", "weather,resource,gnss,stations,science"),
        # Everything CelesTrak added in the last 30 days, behind the "Recent" catalogue view.
        os.getenv("CELESTRAK_RECENT_GROUP", "last-30-days"),
    )).split(",")
    if group.strip()
))
REFRESH_SECONDS = int(os.getenv("TLE_REFRESH_SECONDS", "7200"))
ERROR_COOLDOWN_SECONDS = int(os.getenv("TLE_ERROR_COOLDOWN_SECONDS", "3600"))
MIN_REQUEST_INTERVAL_SECONDS = float(os.getenv("TLE_MIN_REQUEST_INTERVAL_SECONDS", "2"))
STALE_AFTER_HOURS = float(os.getenv("TLE_STALE_AFTER_HOURS", "72"))
CACHE_PATH = Path(os.getenv("TLE_CACHE_PATH", str(Path(os.getenv("DATA_DIR", "/data")) / "tle_catalog.json")))
SNAPSHOT_URL = os.getenv("TLE_SNAPSHOT_URL", "")
SNAPSHOT_CHECK_SECONDS = 300
# GitHub often skips the scheduled job that publishes the snapshot (none ran for 12 hours on 17 Dec 2026).
# When the newest data is older than this, the backend starts that job itself (on-demand runs do start),
# or, without a token that may, fetches the CelesTrak groups directly, in the background and at most once
# per TLE_DIRECT_FALLBACK_EVERY_SECONDS. Direct fetches from Render timed out on 17 Dec 2026.
DIRECT_FALLBACK_AFTER_SECONDS = int(os.getenv("TLE_DIRECT_FALLBACK_AFTER_SECONDS", str(4 * 3600)))
DIRECT_FALLBACK_EVERY_SECONDS = int(os.getenv("TLE_DIRECT_FALLBACK_EVERY_SECONDS", str(2 * 3600)))
# Render's disk is wiped on every restart, so a fallback's result is also published to the snapshot's
# branch (when a GitHub token with Contents write access is set); otherwise each wake-up would fetch again.
SNAPSHOT_GITHUB_REPO = os.getenv("TLE_SNAPSHOT_GITHUB_REPO", "OrbiterToad/sat-orbit")
SNAPSHOT_GITHUB_BRANCH = os.getenv("TLE_SNAPSHOT_GITHUB_BRANCH", "orbital-data")
SNAPSHOT_GITHUB_FILE = "tle_catalog.json"
SNAPSHOT_WORKFLOW = os.getenv("TLE_SNAPSHOT_WORKFLOW", "orbital-data.yml")
SNAPSHOT_WORKFLOW_REF = os.getenv("TLE_SNAPSHOT_WORKFLOW_REF", "master")
SNAPSHOT_AFTER_DISPATCH_SECONDS = 180
FETCH_RETRY_DELAYS_SECONDS = tuple(float(value) for value in os.getenv("TLE_FETCH_RETRY_DELAYS_SECONDS", "10,30").split(",") if value.strip())


@dataclass
class TLE:
    name: str
    line1: str
    line2: str
    epoch: datetime
    is_demo: bool = False

    @property
    def norad_id(self) -> int:
        return from_alpha5(self.line1[2:7])

    @property
    def cospar_id(self) -> str | None:
        designator = self.line1[9:17].strip()
        if not re.fullmatch(r"[0-9]{5}[A-Z]{1,3}", designator):
            return None
        year = int(designator[:2])
        year += 2000 if year < 57 else 1900
        return f"{year}-{designator[2:]}"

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

    @property
    def orbit_tags(self) -> list[str]:
        return orbit_tags(self.line2)

    @property
    def object_kind(self) -> str:
        return object_kind(self.name)


@dataclass
class Catalogue:
    entries: list[TLE]
    status: Literal["sample", "sample_fallback", "snapshot", "cached", "mixed", "synced"]
    last_synced_at: datetime | None = None
    partial: bool = False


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
_group_ids: dict[str, list[int]] = {}
_group_fetched_at: dict[str, datetime] = {}
_cache_by_id: dict[int, TLE] = {item.norad_id: item for item in DEMO_TLES}
_catalog_lock = asyncio.Lock()
_fetch_lock = asyncio.Lock()
_tle_locks: dict[int, asyncio.Lock] = {}
_target_retry_after: dict[int, datetime] = {}
_last_fetch_error_at: datetime | None = None
_last_fetch_error: Exception | None = None
_last_request_started = 0.0
_disk_cache_loaded = False
_next_snapshot_check = 0.0
_last_direct_fallback = 0.0
_direct_fallback_task: asyncio.Task | None = None


def _parse_gp_csv(body: str) -> list[TLE]:
    parsed = []
    for fields in csv.DictReader(io.StringIO(body)):
        try:
            satellite = Satrec()
            # The SGP4 importer requires a fractional part on the epoch.
            if "." not in fields["EPOCH"]:
                fields["EPOCH"] += ".0"
            omm.initialize(satellite, fields)
            line1, line2 = export_tle(satellite)
            if len(line1) != 69 or len(line2) != 69:
                continue
            item = TLE(fields["OBJECT_NAME"], line1, line2, _parse_epoch(line1))
            _ = item.category
            parsed.append(item)
        except (KeyError, ValueError, TypeError, OverflowError, ZeroDivisionError):
            continue
    return parsed


def _merge_catalog() -> None:
    global _catalog
    ids = dict.fromkeys(norad_id for group in CELESTRAK_GROUPS for norad_id in _group_ids.get(group, []))
    _catalog = [_cache_by_id[norad_id] for norad_id in ids if norad_id in _cache_by_id]
    if not _catalog:
        _catalog = DEMO_TLES.copy()


def _load_disk_cache() -> None:
    global _disk_cache_loaded
    if _disk_cache_loaded:
        return
    _disk_cache_loaded = True
    try:
        payload = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        _restore_cache(payload)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError, ZeroDivisionError):
        return


def _restore_cache(payload: dict) -> bool:
    global _last_fetch_error_at
    if payload.get("group") != CELESTRAK_GROUP and payload.get("version") != 2:
        return False
    persisted_real = {}
    for record in payload.get("records", []):
        line1, line2 = record["line1"], record["line2"]
        if not record.get("is_demo") and line1.startswith("1 ") and line2.startswith("2 ") and line1[2:7] == line2[2:7]:
            item = TLE(record["name"], line1, line2, _parse_epoch(line1))
            _ = item.category
            persisted_real[item.norad_id] = item
    groups = payload.get("groups")
    if groups is None:
        groups = {CELESTRAK_GROUP.lower(): {
            "ids": payload.get("catalog_ids", list(persisted_real)),
            "fetched_at": payload.get("fetched_at"),
        }}
    restored_groups = {}
    for group in CELESTRAK_GROUPS:
        entry = groups.get(group, {})
        fetched_at = entry.get("fetched_at")
        if not fetched_at:
            continue
        timestamp = datetime.fromisoformat(fetched_at)
        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(tzinfo=timezone.utc)
        if group in _group_fetched_at and timestamp <= _group_fetched_at[group]:
            continue
        ids = [norad_id for norad_id in entry.get("ids", []) if norad_id in persisted_real]
        if group == "gpz-plus":
            ids = [norad_id for norad_id in ids if MOLNIYA_SPACECRAFT.fullmatch(persisted_real[norad_id].name)]
        if ids:
            restored_groups[group] = (ids, timestamp)
    for group, (ids, timestamp) in restored_groups.items():
        _group_ids[group] = ids
        _group_fetched_at[group] = timestamp
    for norad_id, item in persisted_real.items():
        current = _cache_by_id.get(norad_id)
        if current is None or current.is_demo or item.epoch >= current.epoch:
            _cache_by_id[norad_id] = item
    _merge_catalog()
    same_groups = payload.get("version") == 1 or payload.get("configured_groups") == list(CELESTRAK_GROUPS)
    retry_at = payload.get("last_fetch_error_at") if same_groups else None
    _last_fetch_error_at = datetime.fromisoformat(retry_at) if retry_at else None
    if _last_fetch_error_at and _last_fetch_error_at.tzinfo is None:
        _last_fetch_error_at = _last_fetch_error_at.replace(tzinfo=timezone.utc)
    return bool(restored_groups)


def _cache_payload() -> dict:
    return {
        "version": 2,
        "configured_groups": list(CELESTRAK_GROUPS),
        "groups": {
            group: {"ids": _group_ids[group], "fetched_at": fetched_at.isoformat()}
            for group, fetched_at in _group_fetched_at.items()
        },
        "last_fetch_error_at": _last_fetch_error_at.isoformat() if _last_fetch_error_at else None,
        "records": [
            {"name": item.name, "line1": item.line1, "line2": item.line2, "is_demo": item.is_demo}
            for item in _cache_by_id.values()
        ],
    }


def _save_disk_cache() -> None:
    try:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        payload = _cache_payload()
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
        # Connection timeouts and resets are usually brief, so try again before giving up.
        for attempt, delay in enumerate((*FETCH_RETRY_DELAYS_SECONDS, None)):
            _last_request_started = time.monotonic()
            try:
                async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
                    response = await client.get(url, params=params)
                    response.raise_for_status()
                    return response.text
            except httpx.TransportError as exc:
                if delay is None:
                    raise
                logger.warning("CelesTrak request failed (attempt %d), retrying in %ss: %r", attempt + 1, delay, exc)
                await asyncio.sleep(delay)
        raise AssertionError("unreachable")


async def _refresh_snapshot() -> None:
    global _next_snapshot_check
    if time.monotonic() < _next_snapshot_check:
        return
    _next_snapshot_check = time.monotonic() + SNAPSHOT_CHECK_SECONDS
    try:
        async with httpx.AsyncClient(timeout=8, follow_redirects=True) as client:
            response = await client.get(SNAPSHOT_URL)
            response.raise_for_status()
            payload = response.json()
        if _restore_cache(payload):
            _save_disk_cache()
        source_health.ok("celestrak")
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, IndexError, ZeroDivisionError) as exc:
        logger.warning("CelesTrak snapshot refresh failed: %r", exc)
        source_health.failed("celestrak", source_health.describe(exc))


async def _fetch_group(group: str) -> list[TLE]:
    query = {"SPECIAL": group} if group == "gpz-plus" else {"GROUP": group}
    fresh = _parse_gp_csv(await _fetch(CELESTRAK_BASE, {**query, "FORMAT": "csv"}))
    if group == "gpz-plus":
        # Keep Molniya spacecraft from this wider feed of payloads and debris.
        fresh = [item for item in fresh if item.category == "HEO" and MOLNIYA_SPACECRAFT.fullmatch(item.name)]
    if not fresh:
        raise ValueError(f"CelesTrak returned an empty catalogue for {group}.")
    return fresh


def _apply_group(group: str, fresh: list[TLE], fetched_at: datetime) -> None:
    _group_ids[group] = [item.norad_id for item in fresh]
    _group_fetched_at[group] = fetched_at
    for item in fresh:
        cached = _cache_by_id.get(item.norad_id)
        if cached is None or cached.is_demo or item.epoch >= cached.epoch:
            _cache_by_id[item.norad_id] = item


async def _dispatch_refresh_workflow() -> bool:
    """Ask GitHub to run the snapshot job now. Scheduled runs are often skipped, but on-demand runs start
    within a minute or two, and GitHub's runners can reach CelesTrak where Render's servers time out.

    Needs a token with Actions write access; returns False when there is none or GitHub refuses.
    """
    token = _github_token()
    if not token:
        return False
    url = f"https://api.github.com/repos/{SNAPSHOT_GITHUB_REPO}/actions/workflows/{SNAPSHOT_WORKFLOW}/dispatches"
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(url, headers=_github_headers(token), json={"ref": SNAPSHOT_WORKFLOW_REF})
            response.raise_for_status()
    except httpx.HTTPError as exc:
        logger.warning("Could not start the CelesTrak refresh workflow: %r", exc)
        return False
    global _next_snapshot_check
    # Look for the new snapshot once the job has had time to publish it.
    _next_snapshot_check = time.monotonic() + SNAPSHOT_AFTER_DISPATCH_SECONDS
    logger.info("Started the CelesTrak refresh workflow on GitHub.")
    return True


async def _direct_fallback() -> None:
    """Refresh stale data: start the GitHub snapshot job, or else fetch CelesTrak straight from here.

    Runs in the background, so requests keep being answered from the older data while it works.
    """
    if await _dispatch_refresh_workflow():
        return
    fetched: dict[str, tuple[list[TLE], datetime]] = {}
    for group in CELESTRAK_GROUPS:
        try:
            fetched[group] = (await _fetch_group(group), datetime.now(timezone.utc))
            source_health.ok("celestrak")
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("CelesTrak fallback for group %s failed: %r", group, exc)
            source_health.failed("celestrak", source_health.describe(exc))
            break
    if not fetched:
        return
    async with _catalog_lock:
        for group, (fresh, fetched_at) in fetched.items():
            if group not in _group_fetched_at or fetched_at > _group_fetched_at[group]:
                _apply_group(group, fresh, fetched_at)
        _merge_catalog()
        _save_disk_cache()
        payload = _cache_payload()
    logger.info("CelesTrak fallback refreshed %d of %d groups.", len(fetched), len(CELESTRAK_GROUPS))
    await _publish_snapshot(payload)


def _github_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "sat-orbit-celestrak-fallback"}


def _github_token() -> str:
    return (os.getenv("TLE_GITHUB_TOKEN") or os.getenv("USAGE_GITHUB_TOKEN") or "").strip()


async def _publish_snapshot(payload: dict) -> None:
    """Commit the refreshed catalogue to the snapshot branch, as the scheduled job would."""
    token = _github_token()
    if not token:
        return
    url = f"https://api.github.com/repos/{SNAPSHOT_GITHUB_REPO}/contents/{SNAPSHOT_GITHUB_FILE}"
    headers = _github_headers(token)
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            current = await client.get(url, params={"ref": SNAPSHOT_GITHUB_BRANCH}, headers=headers)
            current.raise_for_status()
            content = base64.b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii")
            response = await client.put(url, headers=headers, json={
                "message": "Refresh CelesTrak catalogue (backend fallback)",
                "content": content, "branch": SNAPSHOT_GITHUB_BRANCH, "sha": current.json()["sha"],
            })
            response.raise_for_status()
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        # 409/422 means the scheduled job published at the same moment; its copy is just as fresh.
        logger.warning("Could not publish the CelesTrak fallback snapshot: %r", exc)
        return
    logger.info("Published the CelesTrak fallback snapshot to %s.", SNAPSHOT_GITHUB_BRANCH)


def _maybe_start_direct_fallback() -> None:
    """Start the background CelesTrak fetch when the snapshot data has gone stale (call under _catalog_lock)."""
    global _last_direct_fallback, _direct_fallback_task
    if DIRECT_FALLBACK_AFTER_SECONDS <= 0 or (_direct_fallback_task and not _direct_fallback_task.done()):
        return
    newest = max(_group_fetched_at.values()) if _group_fetched_at else None
    if newest and (datetime.now(timezone.utc) - newest).total_seconds() < DIRECT_FALLBACK_AFTER_SECONDS:
        return
    if _last_direct_fallback and time.monotonic() - _last_direct_fallback < DIRECT_FALLBACK_EVERY_SECONDS:
        return
    _last_direct_fallback = time.monotonic()
    _direct_fallback_task = asyncio.create_task(_direct_fallback())


def last_synced_at() -> datetime | None:
    """When the newest CelesTrak group in the catalogue was fetched (from the saved cache after a restart)."""
    _load_disk_cache()
    return max(_group_fetched_at.values()) if _group_fetched_at else None


def group_membership() -> dict[str, set[int]]:
    """NORAD IDs per CelesTrak group, from the most recent successful sync of each group."""
    return {group: set(ids) for group, ids in _group_ids.items()}


async def get_catalog(source: str = "auto") -> list[TLE]:
    return (await get_catalog_with_freshness(source)).entries


async def get_catalog_with_freshness(source: str = "auto") -> Catalogue:
    global _last_fetch_error_at, _last_fetch_error
    if source == "sample":
        return Catalogue(DEMO_TLES.copy(), "sample")
    async with _catalog_lock:
        _load_disk_cache()
        now = datetime.now(timezone.utc)
        in_cooldown = _last_fetch_error_at and (now - _last_fetch_error_at).total_seconds() < ERROR_COOLDOWN_SECONDS
        refreshed_groups = 0
        if SNAPSHOT_URL:
            await _refresh_snapshot()
            _maybe_start_direct_fallback()
        elif not in_cooldown:
            for group in CELESTRAK_GROUPS:
                fetched_at = _group_fetched_at.get(group)
                if fetched_at and (now - fetched_at).total_seconds() < REFRESH_SECONDS:
                    continue
                try:
                    fresh = await _fetch_group(group)
                except (httpx.HTTPError, ValueError) as exc:
                    _last_fetch_error_at = datetime.now(timezone.utc)
                    _last_fetch_error = exc
                    logger.warning("CelesTrak group %s refresh failed: %r", group, exc)
                    source_health.failed("celestrak", source_health.describe(exc))
                    _save_disk_cache()
                    break
                _apply_group(group, fresh, datetime.now(timezone.utc))
                refreshed_groups += 1
                source_health.ok("celestrak")
                _last_fetch_error_at = None
                _last_fetch_error = None
                _merge_catalog()
                _save_disk_cache()

        entries = _catalog
        if source == "celestrak":
            entries = [item for item in _catalog if not item.is_demo]
            if not entries:
                raise RuntimeError("CelesTrak data is unavailable; try Auto or Sample mode.") from _last_fetch_error
        synced_groups = len(_group_fetched_at)
        if not synced_groups:
            return Catalogue(_catalog, "sample_fallback")

        if SNAPSHOT_URL:
            status = "snapshot"
        elif not refreshed_groups:
            status = "cached"
        elif refreshed_groups < synced_groups:
            status = "mixed"
        else:
            status = "synced"
        return Catalogue(
            entries,
            status,
            last_synced_at=max(_group_fetched_at.values()),
            partial=synced_groups < len(CELESTRAK_GROUPS),
        )


async def get_tle(norad_id: int, source: str = "auto") -> TLE:
    if source == "sample":
        sample = next((item for item in DEMO_TLES if item.norad_id == norad_id), None)
        if sample:
            return sample
        raise LookupError(f"No sample TLE found for NORAD {norad_id}.")
    lock = _tle_locks.setdefault(norad_id, asyncio.Lock())
    async with lock:
        cached = _cache_by_id.get(norad_id)
        if cached and not cached.is_demo and cached.age_hours < REFRESH_SECONDS / 3600:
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
        if SNAPSHOT_URL:
            raise LookupError(f"NORAD {norad_id} is not in the CelesTrak snapshot.")
        if _last_fetch_error_at and (datetime.now(timezone.utc) - _last_fetch_error_at).total_seconds() < ERROR_COOLDOWN_SECONDS:
            raise RuntimeError("Orbital data provider is in its retry cooldown.") from _last_fetch_error
        retry_after = _target_retry_after.get(norad_id)
        if retry_after and datetime.now(timezone.utc) < retry_after:
            raise RuntimeError("Orbital data provider is in its retry cooldown.")
        try:
            body = await _fetch(CELESTRAK_BASE, {"CATNR": str(norad_id), "FORMAT": "csv"})
            matches = _parse_gp_csv(body)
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
