import asyncio
import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import httpx

CELESTRAK_BASE = os.getenv("CELESTRAK_URL", "https://celestrak.org/NORAD/elements/gp.php")
CELESTRAK_GROUP = os.getenv("CELESTRAK_GROUP", "visual")
REFRESH_SECONDS = int(os.getenv("TLE_REFRESH_SECONDS", "3600"))
_catalog: list["TLE"] = []
_catalog_loaded_at: datetime | None = None
_cache_by_id: dict[int, "TLE"] = {}
_lock = asyncio.Lock()

@dataclass
class TLE:
    name: str
    line1: str
    line2: str
    epoch: datetime

    @property
    def norad_id(self) -> int:
        return int(self.line1[2:7])

    @property
    def age_hours(self) -> float:
        return round((datetime.now(timezone.utc) - self.epoch).total_seconds() / 3600, 1)

    @property
    def category(self) -> str:
        period = 1440 / float(self.line2[52:63])
        return "LEO" if period < 128 else "MEO" if period < 2256 else "GEO"

def _parse_epoch(line1: str) -> datetime:
    year = int(line1[18:20]); day = float(line1[20:32])
    year += 2000 if year < 57 else 1900
    return datetime(year, 1, 1, tzinfo=timezone.utc) + timedelta(days=day - 1)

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

async def _fetch(url: str, params: dict[str, str]) -> str:
    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        response = await client.get(url, params=params)
        response.raise_for_status()
        return response.text

async def get_catalog() -> list[TLE]:
    global _catalog, _catalog_loaded_at
    now = datetime.now(timezone.utc)
    async with _lock:
        if _catalog and _catalog_loaded_at and (now - _catalog_loaded_at).total_seconds() < REFRESH_SECONDS:
            return _catalog
        body = await _fetch(CELESTRAK_BASE, {"GROUP": CELESTRAK_GROUP, "FORMAT": "TLE"})
        fresh = _parse_tle_blocks(body)
        if not fresh:
            raise ValueError("CelesTrak returned an empty satellite catalogue.")
        _catalog = fresh
        _cache_by_id.update({item.norad_id: item for item in fresh})
        _catalog_loaded_at = now
        return _catalog

async def get_tle(norad_id: int) -> TLE:
    cached = _cache_by_id.get(norad_id)
    if cached and cached.age_hours < REFRESH_SECONDS / 3600:
        return cached
    try:
        catalogue = await get_catalog()
        for item in catalogue:
            if item.norad_id == norad_id:
                return item
    except (httpx.HTTPError, ValueError):
        if cached:
            return cached
        raise
    body = await _fetch(CELESTRAK_BASE, {"CATNR": str(norad_id), "FORMAT": "TLE"})
    matches = _parse_tle_blocks(body)
    if not matches:
        raise LookupError(f"No TLE found for NORAD {norad_id}.")
    _cache_by_id[norad_id] = matches[0]
    return matches[0]

async def get_iss_tle() -> TLE:
    return await get_tle(25544)
