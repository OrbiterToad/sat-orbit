import asyncio
from dataclasses import dataclass
import os
from datetime import datetime, timedelta, timezone

import httpx

CELESTRAK_URL = os.getenv("CELESTRAK_URL", "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE")
_cached: "TLE | None" = None
_lock = asyncio.Lock()

@dataclass
class TLE:
    name: str
    line1: str
    line2: str
    epoch: datetime

    @property
    def age_hours(self) -> float:
        return round((datetime.now(timezone.utc) - self.epoch).total_seconds() / 3600, 1)

def _epoch_from_line(line1: str) -> datetime:
    year = int(line1[18:20]); day = float(line1[20:32])
    year += 2000 if year < 57 else 1900
    return datetime(year, 1, 1, tzinfo=timezone.utc) + timedelta(days=day - 1)

async def get_iss_tle() -> TLE:
    global _cached
    async with _lock:
        if _cached and _cached.age_hours < 1:
            return _cached
        async with httpx.AsyncClient(timeout=12, follow_redirects=True) as client:
            response = await client.get(CELESTRAK_URL)
            response.raise_for_status()
        lines = [line.strip() for line in response.text.splitlines() if line.strip()]
        if len(lines) < 3 or not lines[1].startswith("1 ") or not lines[2].startswith("2 "):
            raise ValueError("CelesTrak returned an invalid ISS TLE.")
        _cached = TLE(lines[0], lines[1], lines[2], _epoch_from_line(lines[1]))
        return _cached
