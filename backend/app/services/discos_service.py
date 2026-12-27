import asyncio
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import httpx

from app.services import source_health

BASE_URL = "https://discosweb.esoc.esa.int/api"
CACHE_PATH = Path(os.getenv("DATA_DIR", "/data")) / "discos_metadata.json"
CACHE_TTL_SECONDS = int(os.getenv("DISCOS_CACHE_TTL_SECONDS", "86400"))
_cache: dict[int, dict] = {}
_cache_lock = asyncio.Lock()
_object_locks: dict[int, asyncio.Lock] = {}
_cache_loaded = False


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _load_cache() -> None:
    global _cache_loaded
    if _cache_loaded:
        return
    _cache_loaded = True
    try:
        saved = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        for norad_id, entry in saved.items():
            _cache[int(norad_id)] = entry
    except (FileNotFoundError, OSError, ValueError, TypeError):
        return


def _save_cache() -> None:
    try:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        temporary = CACHE_PATH.with_suffix(".tmp")
        temporary.write_text(json.dumps(_cache, separators=(",", ":")), encoding="utf-8")
        os.replace(temporary, CACHE_PATH)
    except OSError:
        return


def _normalize(record: dict, included: list[dict], norad_id: int) -> dict:
    attributes = record.get("attributes", {})
    launch = next((item for item in included if item.get("type") == "launch"), None)
    launch_epoch = (launch or {}).get("attributes", {}).get("epoch")
    operators = [item.get("attributes", {}).get("name") for item in included if item.get("type") == "organisation"]
    operators = [name for name in operators if name]
    return {
        "norad_id": norad_id,
        "name": attributes.get("name"),
        "cospar_id": attributes.get("cosparId"),
        "object_class": attributes.get("objectClass"),
        "mission": attributes.get("mission"),
        "mass_kg": attributes.get("mass"),
        "shape": attributes.get("shape"),
        "dimensions_m": {
            "width": attributes.get("width"),
            "height": attributes.get("height"),
            "depth": attributes.get("depth"),
            "diameter": attributes.get("diameter"),
            "span": attributes.get("span"),
        },
        "first_epoch": attributes.get("firstEpoch"),
        "launch_epoch": launch_epoch,
        "operators": operators,
        "active": attributes.get("active"),
    }


async def _query(filter_text: str, api_key: str, norad_id: int | None = None) -> dict | None:
    """The first matching DISCOSweb object, or None. An unreadable reply (a maintenance page, say) raises RuntimeError,
    which the routes report as missing ESA facts instead of failing the whole answer."""
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Accept": "application/vnd.api+json",
        "DiscosWeb-Api-Version": "2",
    }
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
            response = await client.get(
                f"{BASE_URL}/objects",
                params={"filter": filter_text, "page[size]": 1, "include": "launch,operators"},
                headers=headers,
            )
            response.raise_for_status()
            payload = response.json()
        records = payload["data"]
        result = None
        if records:
            number = norad_id if norad_id is not None else records[0].get("attributes", {}).get("satno")
            result = _normalize(records[0], payload.get("included", []), number)
    except httpx.HTTPError as exc:
        source_health.failed("discos", source_health.describe(exc))
        raise
    except (ValueError, KeyError, TypeError, AttributeError, IndexError) as exc:
        source_health.failed("discos", "Unreadable reply")
        raise RuntimeError("ESA DISCOSweb metadata is temporarily unavailable.") from exc
    source_health.ok("discos")
    return result


async def get_discos_metadata(norad_id: int) -> dict:
    async with _cache_lock:
        _load_cache()
        entry = _cache.get(norad_id)
        if entry:
            fetched_at = datetime.fromisoformat(entry["fetched_at"])
            if (_utc_now() - fetched_at).total_seconds() < CACHE_TTL_SECONDS:
                return entry

    lock = _object_locks.setdefault(norad_id, asyncio.Lock())
    async with lock:
        async with _cache_lock:
            entry = _cache.get(norad_id)
            if entry:
                fetched_at = datetime.fromisoformat(entry["fetched_at"])
                if (_utc_now() - fetched_at).total_seconds() < CACHE_TTL_SECONDS:
                    return entry

        api_key = os.getenv("DISCOWEB_ESA_API_KEY", "").strip()
        if not api_key:
            raise RuntimeError("DISCOSweb API key is not configured on the backend.")

        try:
            normalized = await _query(f"eq(satno,{norad_id})", api_key, norad_id)
        except (httpx.HTTPError, RuntimeError):
            if entry:
                return {**entry, "cache_stale": True}
            raise

        entry = {
            "available": normalized is not None,
            "norad_id": norad_id,
            "source": "ESA DISCOSweb",
            "source_url": "https://discosweb.esoc.esa.int/",
            "fetched_at": _utc_now().isoformat().replace("+00:00", "Z"),
            "cache_stale": False,
            "metadata": normalized,
        }
        async with _cache_lock:
            _cache[norad_id] = entry
            _save_cache()
        return entry


COSPAR_CACHE_PATH = Path(os.getenv("DATA_DIR", "/data")) / "discos_cospar_metadata.json"
_cospar_cache: dict[str, dict] | None = None
_cospar_locks: dict[str, asyncio.Lock] = {}


def _load_cospar_cache() -> dict[str, dict]:
    global _cospar_cache
    if _cospar_cache is None:
        try:
            _cospar_cache = json.loads(COSPAR_CACHE_PATH.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _cospar_cache = {}
    return _cospar_cache


async def get_discos_metadata_by_cospar(cospar_id: str) -> dict:
    """DISCOSweb metadata matched by international designator, for objects without NORAD IDs in the catalogue."""
    lock = _cospar_locks.setdefault(cospar_id, asyncio.Lock())
    async with lock:
        cache = _load_cospar_cache()
        entry = cache.get(cospar_id)
        if entry and (_utc_now() - datetime.fromisoformat(entry["fetched_at"])).total_seconds() < CACHE_TTL_SECONDS:
            return entry
        api_key = os.getenv("DISCOWEB_ESA_API_KEY", "").strip()
        if not api_key:
            if entry:
                return {**entry, "cache_stale": True}
            raise RuntimeError("DISCOSweb API key is not configured on the backend.")
        try:
            normalized = await _query(f"eq(cosparId,'{cospar_id}')", api_key)
        except (httpx.HTTPError, RuntimeError):
            if entry:
                return {**entry, "cache_stale": True}
            raise
        entry = {
            "available": normalized is not None,
            "cospar_id": cospar_id,
            "source": "ESA DISCOSweb",
            "source_url": "https://discosweb.esoc.esa.int/",
            "fetched_at": _utc_now().isoformat().replace("+00:00", "Z"),
            "cache_stale": False,
            "metadata": normalized,
        }
        cache[cospar_id] = entry
        try:
            COSPAR_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
            temporary = COSPAR_CACHE_PATH.with_suffix(".tmp")
            temporary.write_text(json.dumps(cache, separators=(",", ":")), encoding="utf-8")
            os.replace(temporary, COSPAR_CACHE_PATH)
        except OSError:
            pass
        return entry
