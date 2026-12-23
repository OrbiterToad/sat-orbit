"""Precompute Horizons trajectories for every L1/L2 and deep-space spacecraft (weekly job).

Usage: python -m app.services.precompute_trajectories
Reads the Lagrange registry and writes FAR_TRAJECTORIES_PATH (default $DATA_DIR/far_trajectories.json).
The backend serves these samples before calling Horizons, so the first view of a spacecraft is instant
and a restart that wipes the cache does not slow it down again.
"""

import asyncio
import json
import os
from datetime import datetime, timedelta, timezone

from app.services import deep_space_service, horizons_service, lagrange_service
from app.services.horizons_service import GEOCENTRIC, HELIOCENTRIC, NoEphemeris, series_key

# Margins cover the frontend's request blocks (30 days for L1/L2, 120 for deep space) plus a week until the next run.
LAGRANGE_BEFORE_DAYS = int(os.getenv("PRECOMPUTE_LAGRANGE_BEFORE_DAYS", "100"))
LAGRANGE_AFTER_DAYS = int(os.getenv("PRECOMPUTE_LAGRANGE_AFTER_DAYS", "130"))
DEEP_BEFORE_DAYS = int(os.getenv("PRECOMPUTE_DEEP_BEFORE_DAYS", "500"))
DEEP_AFTER_DAYS = int(os.getenv("PRECOMPUTE_DEEP_AFTER_DAYS", "520"))


def _row(sample: dict) -> list:
    return [sample["t"], *[round(value, 1) for value in sample["r"]], *[round(value, 6) for value in sample["v"]]]


async def build() -> dict:
    registry, _ = await lagrange_service.get_registry()
    if registry is None:
        registry = await lagrange_service.discover()
        lagrange_service.save_registry(registry)
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    series: dict[str, dict] = {}
    missing: list[str] = []

    async def add(command, start, stop, step, center, ref_plane):
        key = series_key(command, center, ref_plane, step)
        try:
            vectors = await horizons_service.with_retries(lambda: horizons_service.get_vectors(
                command, start, stop, step, center=center, ref_plane=ref_plane, use_precomputed=False,
            ))
        except NoEphemeris:
            missing.append(key)
            return
        series[key] = {"start": start.isoformat().replace("+00:00", "Z"), "stop": stop.isoformat().replace("+00:00", "Z"),
                       "samples": [_row(sample) for sample in vectors["samples"]]}

    l_start, l_stop = today - timedelta(days=LAGRANGE_BEFORE_DAYS), today + timedelta(days=LAGRANGE_AFTER_DAYS)
    for command in [lagrange_service.SUN_ID, *lagrange_service.POINT_IDS.values()]:
        await add(command, l_start, l_stop, "1 h", GEOCENTRIC, "FRAME")
    for entry in lagrange_service.lagrange_entries(registry):
        await add(entry["id"], l_start, l_stop, "1 h", GEOCENTRIC, "FRAME")

    d_start, d_stop = today - timedelta(days=DEEP_BEFORE_DAYS), today + timedelta(days=DEEP_AFTER_DAYS)
    bodies = [*deep_space_service.PLANETS, *deep_space_service.DWARF_PLANETS]
    for planet in bodies:
        await add(planet["id"], d_start, d_stop, "1 d", HELIOCENTRIC, "ECLIPTIC")
    for entry in registry["spacecraft"]:
        classification = str(entry.get("classification", ""))
        if classification == "deep-space" or classification.startswith("planet-orbiter:"):
            await add(entry["id"], d_start, d_stop, "1 d", HELIOCENTRIC, "ECLIPTIC")

    for planet in bodies:
        if not planet.get("orbit", True):
            continue
        orbit_start = planet.get("orbit_start", deep_space_service.ORBIT_START)
        # Same ID as deep_space_service.planet_orbits asks for (Pluto's orbit line uses its barycentre, 9).
        await add(planet.get("orbit_id", planet["id"]), orbit_start, orbit_start + timedelta(days=planet["period_days"]), "360", HELIOCENTRIC, "ECLIPTIC")

    return {
        "version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "registry_discovered_at": registry["discovered_at"],
        "window_start": min(l_start, d_start).isoformat().replace("+00:00", "Z"),
        "window_stop": max(l_stop, d_stop).isoformat().replace("+00:00", "Z"),
        "series": series,
        "no_ephemeris": missing,
    }


async def main() -> None:
    bundle = await build()
    path = horizons_service.PRECOMPUTED_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(bundle, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {len(bundle['series'])} series ({path.stat().st_size / 1e6:.1f} MB) to {path}; no ephemeris for {len(bundle['no_ephemeris'])}.")


if __name__ == "__main__":
    asyncio.run(main())
