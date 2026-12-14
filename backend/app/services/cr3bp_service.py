"""Idealized Sun–Earth halo orbits from JPL's Three-Body Periodic Orbit Catalog.

These are circular restricted three-body (CR3BP) simulations: one period of a catalogued
initial state is integrated and shown looped. They omit the Moon, Earth's eccentric orbit
and solar radiation pressure, so they are illustrations, not spacecraft ephemerides.
"""

import asyncio
import os
from datetime import datetime, timezone
from pathlib import Path

import httpx
import numpy as np
from scipy.integrate import solve_ivp

from app.services.cache_store import read_cache, write_cache

CATALOG_URL = os.getenv("PERIODIC_ORBITS_URL", "https://ssd-api.jpl.nasa.gov/periodic_orbits.api")
CACHE_TTL_SECONDS = int(os.getenv("PERIODIC_ORBITS_CACHE_TTL_SECONDS", str(30 * 86400)))
CACHE_DIR = Path(os.getenv("DATA_DIR", "/data")) / "periodic_orbits"
# Pick a classical halo centred on its libration point (not a near-rectilinear one that swings
# towards Earth) with an out-of-plane amplitude close to this, similar to Webb's and SOHO's orbits.
TARGET_Z_AMPLITUDE_KM = float(os.getenv("HALO_TARGET_Z_AMPLITUDE_KM", "500000"))
MAX_CENTRE_OFFSET_KM = 250_000
SAMPLES = 720
CLOSURE_TOLERANCE = 1e-6  # in normalized length units (about 150 km)
_locks: dict[int, asyncio.Lock] = {}
_computed: dict[int, dict] = {}


async def _catalog(libration_point: int) -> tuple[datetime, dict]:
    path = CACHE_DIR / f"sun-earth-halo-L{libration_point}.json"
    cached = read_cache(path)
    now = datetime.now(timezone.utc)
    if cached and (now - cached[0]).total_seconds() < CACHE_TTL_SECONDS:
        return cached
    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
            response = await client.get(CATALOG_URL, params={
                "sys": "sun-earth", "family": "halo", "libr": str(libration_point), "branch": "N",
            })
            response.raise_for_status()
            payload = response.json()
        if "data" not in payload:
            raise ValueError(payload.get("message", "Periodic orbit catalog returned no data."))
    except (httpx.HTTPError, ValueError):
        if cached:
            return cached
        raise
    write_cache(path, now, payload)
    return now, payload


def _equations(mu: float):
    def derivatives(_t, state):
        x, y, z, vx, vy, vz = state
        r1 = np.sqrt((x + mu) ** 2 + y**2 + z**2)
        r2 = np.sqrt((x - 1 + mu) ** 2 + y**2 + z**2)
        ax = 2 * vy + x - (1 - mu) * (x + mu) / r1**3 - mu * (x - 1 + mu) / r2**3
        ay = -2 * vx + y - (1 - mu) * y / r1**3 - mu * y / r2**3
        az = -(1 - mu) * z / r1**3 - mu * z / r2**3
        return [vx, vy, vz, ax, ay, az]
    return derivatives


def _integrate(state: np.ndarray, period: float, mu: float):
    times = np.linspace(0, period, SAMPLES + 1)
    solution = solve_ivp(_equations(mu), (0, period), state, method="DOP853", rtol=1e-12, atol=1e-12, t_eval=times)
    return solution.y.T


def compute_halo(payload: dict, libration_point: int, target_z_km: float = TARGET_Z_AMPLITUDE_KM) -> dict:
    system = payload["system"]
    mu = float(system["mass_ratio"])
    length_unit = float(system["lunit"])
    time_unit = float(system["tunit"])
    point_x = float(system[f"L{libration_point}"][0])
    rows = sorted(([float(value) for value in row] for row in payload["data"]), key=lambda row: row[6])

    def evaluate(index: int):
        row = rows[index]
        path = _integrate(np.array(row[:6]), row[7], mu)
        centre_offset = abs(float(path[:, 0].mean()) - point_x) * length_unit
        z_amplitude = float(np.ptp(path[:, 2]) / 2 * length_unit)
        penalty = 0 if centre_offset <= MAX_CENTRE_OFFSET_KM else 1e9 + centre_offset
        return penalty + abs(z_amplitude - target_z_km), row, path

    # Coarse pass over the family, then a fine pass around the best candidate.
    stride = max(1, len(rows) // 80)
    coarse = min((evaluate(index) + (index,) for index in range(0, len(rows), stride)), key=lambda item: item[0])
    centre = coarse[3]
    _, row, path = min(
        (evaluate(index) for index in range(max(0, centre - stride), min(len(rows), centre + stride + 1), max(1, stride // 10))),
        key=lambda item: item[0],
    )
    closure = float(np.linalg.norm(path[-1, :3] - path[0, :3]))
    earth_x = 1 - mu
    positions_km = np.column_stack([(path[:, 0] - earth_x) * length_unit, path[:, 1] * length_unit, path[:, 2] * length_unit])
    return {
        "simulated": True,
        "label": "Idealized L1/L2 halo — three-body simulation, phase arbitrary",
        "frame": "sun-earth-rotating",
        "source": "JPL Three-Body Periodic Orbit Catalog; integrated with DOP853",
        "period_seconds": round(row[7] * time_unit, 1),
        "jacobi": row[6],
        "y_amplitude_km": round(float(np.ptp(path[:, 1]) / 2 * length_unit), 0),
        "z_amplitude_km": round(float(np.ptp(path[:, 2]) / 2 * length_unit), 0),
        "closure_error_km": round(closure * length_unit, 3),
        "closed": closure <= CLOSURE_TOLERANCE,
        "rotating_km": np.round(positions_km, 1).tolist(),
    }


async def get_halo(libration_point: int) -> dict:
    if libration_point not in (1, 2):
        raise ValueError("libr must be 1 or 2.")
    lock = _locks.setdefault(libration_point, asyncio.Lock())
    async with lock:
        fetched_at, payload = await _catalog(libration_point)
        cached = _computed.get(libration_point)
        if cached and cached["catalog_fetched_at"] == fetched_at:
            return cached["halo"]
        # The integration is cached on disk, so it runs once per catalog download rather than per restart.
        result_path = CACHE_DIR / f"halo-L{libration_point}-result.json"
        saved = read_cache(result_path)
        if saved and saved[0] == fetched_at:
            halo = saved[1]
        else:
            halo = await asyncio.to_thread(compute_halo, payload, libration_point)
            write_cache(result_path, fetched_at, halo)
        halo = {**halo, "libration_point": f"L{libration_point}", "catalog_fetched_at": fetched_at.isoformat().replace("+00:00", "Z")}
        _computed[libration_point] = {"catalog_fetched_at": fetched_at, "halo": halo}
        return halo


async def warm_up() -> None:
    """Compute both halos at startup so the first request is served from memory."""
    for libration_point in (1, 2):
        try:
            await get_halo(libration_point)
        except Exception as exc:  # noqa: BLE001 - warm-up must never stop the app
            import logging
            logging.getLogger(__name__).warning("Halo warm-up failed: %r", exc)
