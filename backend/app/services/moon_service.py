"""The large moons of Jupiter and Saturn, and Pluto's moon Charon, relative to their planet's centre, from JPL Horizons.

Io goes round Jupiter in 1.8 days, so the daily heliocentric samples used for planets would put it
thousands of km off. Each moon is instead sampled planet-centred (ecliptic J2000) at about 1/40 of its
orbit (1 to 6 hours), over a fixed block of BLOCK_DAYS plus a quarter block on each side, so nearby
requests share one cached Horizons query. The frontend adds these offsets to the planet's position.
"""

import asyncio
from datetime import datetime, timedelta, timezone

from app.services import horizons_service

BLOCK_DAYS = 10
MOON_CACHE_TTL_SECONDS = 30 * 86400

# Horizons IDs, mean radii (km) and sidereal orbital periods (days), from JPL's satellite physical parameters.
MOONS = [
    {"key": "io", "name": "Io", "id": "501", "planet": "jupiter", "center": "599", "period_days": 1.769},
    {"key": "europa", "name": "Europa", "id": "502", "planet": "jupiter", "center": "599", "period_days": 3.551},
    {"key": "ganymede", "name": "Ganymede", "id": "503", "planet": "jupiter", "center": "599", "period_days": 7.155},
    {"key": "callisto", "name": "Callisto", "id": "504", "planet": "jupiter", "center": "599", "period_days": 16.689},
    {"key": "mimas", "name": "Mimas", "id": "601", "planet": "saturn", "center": "699", "period_days": 0.942},
    {"key": "enceladus", "name": "Enceladus", "id": "602", "planet": "saturn", "center": "699", "period_days": 1.370},
    {"key": "tethys", "name": "Tethys", "id": "603", "planet": "saturn", "center": "699", "period_days": 1.888},
    {"key": "dione", "name": "Dione", "id": "604", "planet": "saturn", "center": "699", "period_days": 2.737},
    {"key": "rhea", "name": "Rhea", "id": "605", "planet": "saturn", "center": "699", "period_days": 4.518},
    {"key": "titan", "name": "Titan", "id": "606", "planet": "saturn", "center": "699", "period_days": 15.945},
    {"key": "iapetus", "name": "Iapetus", "id": "608", "planet": "saturn", "center": "699", "period_days": 79.33},
    {"key": "charon", "name": "Charon", "id": "901", "planet": "pluto", "center": "999", "period_days": 6.387},
]
MOON_BY_KEY = {moon["key"]: moon for moon in MOONS}


def step_hours(period_days: float) -> int:
    """About 40 samples per orbit, between 1 and 6 hours, so Hermite interpolation stays within a few km."""
    return int(min(6, max(1, round(period_days * 24 / 40))))


def block_window(at: datetime) -> tuple[datetime, datetime]:
    epoch = datetime(2000, 1, 1, tzinfo=timezone.utc)
    block = timedelta(days=BLOCK_DAYS)
    index = (at.astimezone(timezone.utc) - epoch) // block
    return epoch + index * block - block / 4, epoch + (index + 1) * block + block / 4


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


async def moons_trajectory(at: datetime) -> dict:
    start, stop = block_window(at)

    async def one(moon: dict) -> tuple[str, dict]:
        step = step_hours(moon["period_days"])
        vectors = await horizons_service.get_vectors(
            moon["id"], start, stop, f"{step} h", center=f"500@{moon['center']}", ref_plane="ECLIPTIC",
            ttl_seconds=MOON_CACHE_TTL_SECONDS,
        )
        samples = vectors["samples"]
        return moon["key"], {
            "name": moon["name"],
            "planet": moon["planet"],
            "step_seconds": step * 3600,
            "fetched_at": vectors["fetched_at"],
            "times": [sample["t"] for sample in samples],
            "positions_km": [[round(value) for value in sample["r"]] for sample in samples],
            "velocities_km_s": [[round(value, 4) for value in sample["v"]] for sample in samples],
        }

    moons = dict(await asyncio.gather(*(one(moon) for moon in MOONS)))
    return {"start": _iso(start), "end": _iso(stop), "frame": "planet-centred-ecliptic-j2000", "moons": moons}
