"""The moons of Mars, the large moons of Jupiter and Saturn, and Pluto's moon Charon, relative to their planet's centre, from JPL Horizons.

Io goes round Jupiter in 1.8 days, so the daily heliocentric samples used for planets would put it
thousands of km off. Each moon is instead sampled planet-centred (ecliptic J2000) at about 1/40 of its
orbit (15 minutes to 6 hours), over a fixed block of BLOCK_DAYS plus a quarter block on each side, so nearby
requests share one cached Horizons query. The frontend adds these offsets to the planet's position.
"""

import asyncio
from datetime import datetime, timedelta, timezone

from app.services import horizons_service

BLOCK_DAYS = 10
MOON_CACHE_TTL_SECONDS = 30 * 86400

# Horizons IDs, mean radii (km) and sidereal orbital periods (days), from JPL's satellite physical parameters.
MOONS = [
    # Tiny and fast: finer steps and decimals keep the error well below their few km of size.
    {"key": "phobos", "name": "Phobos", "id": "401", "planet": "mars", "center": "499", "period_days": 0.319, "step_minutes": 15, "digits": 2},
    {"key": "deimos", "name": "Deimos", "id": "402", "planet": "mars", "center": "499", "period_days": 1.263, "step_minutes": 45, "digits": 2},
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


def step_minutes(moon: dict) -> int:
    """About 40 samples per orbit, between 1 and 6 hours unless the moon sets its own, so Hermite interpolation stays within a few km."""
    return moon.get("step_minutes") or 60 * int(min(6, max(1, round(moon["period_days"] * 24 / 40))))


def block_window(at: datetime) -> tuple[datetime, datetime]:
    epoch = datetime(2000, 1, 1, tzinfo=timezone.utc)
    block = timedelta(days=BLOCK_DAYS)
    index = (at.astimezone(timezone.utc) - epoch) // block
    return epoch + index * block - block / 4, epoch + (index + 1) * block + block / 4


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


async def moons_trajectory(at: datetime, planet: str | None = None) -> dict:
    """Every moon, or only those of one planet, which needs far fewer Horizons requests."""
    start, stop = block_window(at)

    async def one(moon: dict) -> tuple[str, dict]:
        step = step_minutes(moon)
        digits = moon.get("digits")
        vectors = await horizons_service.get_vectors(
            moon["id"], start, stop, f"{step // 60} h" if step % 60 == 0 else f"{step} m", center=f"500@{moon['center']}", ref_plane="ECLIPTIC",
            ttl_seconds=MOON_CACHE_TTL_SECONDS,
        )
        samples = vectors["samples"]
        return moon["key"], {
            "name": moon["name"],
            "planet": moon["planet"],
            "step_seconds": step * 60,
            "fetched_at": vectors["fetched_at"],
            "times": [sample["t"] for sample in samples],
            "positions_km": [[round(value, digits) for value in sample["r"]] for sample in samples],
            "velocities_km_s": [[round(value, 6 if digits else 4) for value in sample["v"]] for sample in samples],
        }

    moons = dict(await asyncio.gather(*(one(moon) for moon in MOONS if planet in (None, moon["planet"]))))
    return {"start": _iso(start), "end": _iso(stop), "frame": "planet-centred-ecliptic-j2000", "moons": moons}
