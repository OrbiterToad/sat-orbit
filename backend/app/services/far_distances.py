"""Distances shown in the spacecraft list, recomputed for the moment of the request.

The registry stores the distances from its weekly discovery run, so they drift by up to a week from what
the details panel shows. These helpers recompute them from the precomputed trajectory bundle (no Horizons
calls) and keep the registry value only when the bundle does not cover the craft.
"""

from datetime import datetime

import numpy as np

from app.services import horizons_service
from app.services.deep_space_service import PLANET_BY_KEY
from app.services.horizons_service import GEOCENTRIC, HELIOCENTRIC

EARTH_ID = "399"
# A craft this close to its planet moves too much in a day for the daily samples to place it.
NEAR_PLANET_KM = 200_000
POINT_IDS = {"L1": "31", "L2": "32"}  # Horizons SEMB-L1 and SEMB-L2, as in lagrange_service


def _iso(value: datetime) -> str:
    return value.replace(microsecond=0).isoformat().replace("+00:00", "Z")


async def lagrange_now(entries: list[dict], at: datetime) -> list[dict]:
    """L1/L2 craft: distance from Earth and from their point, in the geocentric frame the details panel uses."""
    points = {name: await horizons_service.precomputed_position(body, at, GEOCENTRIC, "FRAME", "1 h") for name, body in POINT_IDS.items()}
    result = []
    for entry in entries:
        position = await horizons_service.precomputed_position(entry["id"], at, GEOCENTRIC, "FRAME", "1 h")
        point = points.get(entry.get("classification"))
        if position is None or point is None:
            result.append(entry)
            continue
        craft = np.array(position)
        result.append({
            **entry,
            "reference_distance_km": round(float(np.linalg.norm(craft - np.array(point))), 1),
            "distance_from_earth_km": round(float(np.linalg.norm(craft)), 1),
            "distance_at": _iso(at),
        })
    return result


async def deep_now(entries: list[dict], at: datetime) -> list[dict]:
    """Deep-space craft: distance from Earth from the same daily heliocentric samples the details panel uses.

    Those samples can't follow a craft circling a planet within hours (they put lunar orbiters up to 20,000 km off),
    so a craft near its planet, and one on its surface, gets the planet's distance, right to within its orbit's size.
    """
    earth = await horizons_service.precomputed_position(EARTH_ID, at, HELIOCENTRIC, "ECLIPTIC", "1 d", hermite=True)
    planets: dict[str, list[float] | None] = {}
    result = []
    for entry in entries:
        position = await horizons_service.precomputed_position(entry["id"], at, HELIOCENTRIC, "ECLIPTIC", "1 d", hermite=True)
        planet = PLANET_BY_KEY.get(str(entry.get("classification", "")).partition("planet-orbiter:")[2])
        if position is not None and planet:
            if planet["id"] not in planets:
                planets[planet["id"]] = await horizons_service.precomputed_position(planet["id"], at, HELIOCENTRIC, "ECLIPTIC", "1 d", hermite=True)
            centre = planets[planet["id"]]
            if centre is not None and np.linalg.norm(np.array(position) - np.array(centre)) < NEAR_PLANET_KM:
                position = centre
        if position is None or earth is None:
            result.append(entry)
            continue
        result.append({
            **entry,
            "distance_from_earth_km": round(float(np.linalg.norm(np.array(position) - np.array(earth))), 0),
            "distance_at": _iso(at),
        })
    return result
